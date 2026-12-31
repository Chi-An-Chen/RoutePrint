"""Same-origin Taipei service. No generic proxy or filesystem access."""

import argparse
import gzip
import io
import json
import math
import sqlite3
import threading
import zipfile
from socketserver import ThreadingMixIn
from urllib.parse import parse_qs, urlsplit
from wsgiref.simple_server import WSGIRequestHandler, WSGIServer, make_server
from wsgiref.util import FileWrapper

from .city import CITY, ROOT, City, distance
from .providers import Geoapify, config
from .walking import RouteError, WalkGraph

FILES = {
    "/": "index.html",
    "/index.html": "index.html",
    "/demo/": "demo/index.html",
    "/demo": "demo/index.html",
    "/demo/index.html": "demo/index.html",
}


def point(value):
    if (
        not isinstance(value, list)
        or len(value) != 2
        or any(type(n) not in (int, float) or not math.isfinite(n) for n in value)
    ):
        raise ValueError()
    return tuple(round(n, 6) for n in value)


def source_archive():
    package = io.BytesIO()
    with zipfile.ZipFile(package, "w", zipfile.ZIP_DEFLATED) as z:
        for name in (
            "LICENSE",
            "THIRD_PARTY.md",
            "repro/CITY.md",
            "repro/CIVIC.md",
            "repro/build_city.py",
            "repro/build_civic.py",
            "repro/build_data.sh",
            "host/__init__.py",
            "host/city.py",
        ):
            z.write(ROOT / name, name)
    return package.getvalue()


class App:
    def __init__(self):
        self.city = City()
        self.graph = WalkGraph(CITY / "osm.sqlite")
        key, limit = config()
        self.geo = Geoapify(key, limit) if key and limit else None
        self.local_slots = threading.BoundedSemaphore(4)

    def route(self, points):
        if not isinstance(points, list) or len(points) not in (2, 3):
            raise ValueError()
        points = list(map(point, points))
        if not all(self.city.boundary.district(*p) for p in points):
            raise RouteError("outside")
        if any(distance(a, b) < 3 for i, a in enumerate(points) for b in points[:i]):
            raise RouteError("same")
        if self.geo:
            try:
                return self.geo.route(points)
            except RouteError as error:
                fallback = "quota" if str(error) == "quota" else "provider"
                return dict(self.graph.route(points), fallback=fallback)
        return self.graph.route(points)

    def api(self, path, env):
        query = parse_qs(env.get("QUERY_STRING", ""), max_num_fields=6)

        def param(k):
            return query.get(k, [""])[0]

        if path == "/api/status":
            return {"city": "Taipei", "provider": "geoapify" if self.geo else "local"}
        if path == "/api/search":
            q = param("q").strip()
            if not 1 <= len(q) <= 96:
                raise ValueError()
            return self.city.search(q)
        if path == "/api/map":
            bounds = list(map(float, param("bbox").split(",")))
            w, s, e, n = bounds
            if not (119 < w < e < 124 and 23 < s < n < 27):
                raise ValueError()
            return self.city.layers(bounds, param("purpose") == "pick")
        if path == "/api/locate":
            return self.city.locate(*point([float(param("lon")), float(param("lat"))]))
        if path == "/api/route":
            if (
                env["REQUEST_METHOD"] != "POST"
                or not 0 < int(env.get("CONTENT_LENGTH") or 0) <= 1024
                or env.get("CONTENT_TYPE", "").split(";")[0].lower()
                != "application/json"
                or env.get("HTTP_SEC_FETCH_SITE", "same-origin")
                not in ("same-origin", "none")
            ):
                raise ValueError()
            origin = env.get("HTTP_ORIGIN")
            if origin and urlsplit(origin).netloc != env.get("HTTP_HOST"):
                raise ValueError()
            payload = json.loads(env["wsgi.input"].read(int(env["CONTENT_LENGTH"])))
            if not isinstance(payload, dict):
                raise ValueError()
            return self.route(payload.get("points"))
        raise KeyError()

    def __call__(self, env, start):
        path = env.get("PATH_INFO", "")
        headers = [
            ("X-Content-Type-Options", "nosniff"),
            ("Referrer-Policy", "no-referrer"),
            ("Cache-Control", "no-store"),
            ("X-Frame-Options", "SAMEORIGIN"),
        ]

        def send(body, kind="application/json; charset=utf-8", status="200 OK"):
            if len(body) > 1800 and "gzip" in env.get("HTTP_ACCEPT_ENCODING", ""):
                body = gzip.compress(body, compresslevel=2)
                headers.extend(
                    [("Vary", "Accept-Encoding"), ("Content-Encoding", "gzip")]
                )
            start(
                status,
                headers + [("Content-Length", str(len(body))), ("Content-Type", kind)],
            )
            return [] if env["REQUEST_METHOD"] == "HEAD" else [body]

        try:
            if path in FILES and env["REQUEST_METHOD"] in ("GET", "HEAD"):
                return send(
                    (ROOT / "dist" / FILES[path]).read_bytes(),
                    "text/html; charset=utf-8",
                )
            if path == "/api/sources":
                headers.append(
                    (
                        "Content-Disposition",
                        "attachment; filename=Routeprint-Taipei-sources.zip",
                    )
                )
                return send(source_archive(), "application/zip")
            if path in ("/api/osm.sqlite", "/api/search.sqlite"):
                # Only the two generated, public geographical databases are distributable.
                name = path.split("/")[-1]
                file = CITY / name
                start(
                    "200 OK",
                    headers
                    + [
                        ("Content-Type", "application/octet-stream"),
                        ("Content-Disposition", "attachment; filename=" + name),
                        ("Content-Length", str(file.stat().st_size)),
                    ],
                )
                return (
                    []
                    if env["REQUEST_METHOD"] == "HEAD"
                    else FileWrapper(file.open("rb"), 65536)
                )
            if not self.local_slots.acquire(timeout=0.5):
                raise RouteError("busy")
            try:
                data = self.api(path, env)
                return send(
                    json.dumps(
                        data, ensure_ascii=False, separators=(",", ":"), allow_nan=False
                    ).encode()
                )
            finally:
                self.local_slots.release()
        except RouteError as e:
            return send(
                json.dumps({"error": str(e)}).encode(),
                status="422 Unprocessable Entity",
            )
        except (ValueError, TypeError, OverflowError):
            return send(b'{"error":"invalid"}', status="400 Bad Request")
        except KeyError:
            return send(b'{"error":"missing"}', status="404 Not Found")
        except (OSError, sqlite3.Error, RuntimeError):
            return send(b'{"error":"service"}', status="503 Service Unavailable")


class Threaded(ThreadingMixIn, WSGIServer):
    daemon_threads = True


class Quiet(WSGIRequestHandler):
    # Query strings can contain addresses, even on localhost.
    def log_message(self, *args):
        pass


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=4174)
    args = parser.parse_args()
    if (
        not (CITY / "search.sqlite").is_file()
        or not (ROOT / "dist/index.html").is_file()
    ):
        parser.error("Build the city data and the Web app first. See README.md.")
    app = App()
    with make_server(
        "127.0.0.1", args.port, app, server_class=Threaded, handler_class=Quiet
    ) as http:
        provider = "Geoapify + local" if app.geo else "local"
        print(f"Routeprint http://127.0.0.1:{args.port}/ · {provider}", flush=True)
        http.serve_forever()
else:
    application = App()
