"""Optional server-side Geoapify routing. Requests, responses and secrets never go to logs."""

import json
import os
import sqlite3
import time
from collections import OrderedDict
from contextlib import closing
from datetime import UTC, datetime
from http.client import HTTPException
from pathlib import Path
from threading import Lock
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, build_opener

from .city import ROOT, distance
from .walking import LIMIT, RouteError


def config(path=ROOT / ".env"):
    settings = {}
    if path.is_file():
        for line in path.read_text().splitlines():
            k, _, v = line.strip().partition("=")
            if k and not k.startswith("#"):
                settings[k.strip()] = v.strip().strip("\"'")

    def value(key, default):
        return os.environ.get(key, settings.get(key, default))

    provider = value("ROUTING_PROVIDER", "auto").strip().lower()
    if provider not in ("auto", "local", "geoapify"):
        raise ValueError("Unknown ROUTING_PROVIDER")
    key = value("GEOAPIFY_API_KEY", "").strip()
    if provider == "geoapify" and not key:
        raise ValueError("GEOAPIFY_API_KEY is required in geoapify mode")
    limit = int(value("GEOAPIFY_DAILY_LIMIT", "2400"))
    if limit < 0:
        raise ValueError("Daily limit must be non-negative")
    return (key if provider != "local" else ""), limit


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Budget:
    """Local UTC quota shared across restarts; count before sending, even on failure."""

    def __init__(self, limit, directory):
        self.limit = limit
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)

    def reserve(self, credits):
        today = datetime.now(UTC).date().isoformat()
        with (
            closing(sqlite3.connect(self.directory / "usage.sqlite", timeout=3)) as db,
            db,
        ):
            db.execute(
                "CREATE TABLE IF NOT EXISTS usage(day TEXT PRIMARY KEY, used INTEGER)"
            )
            db.execute("BEGIN IMMEDIATE")
            db.execute("INSERT OR IGNORE INTO usage VALUES (?,0)", (today,))
            if not db.execute(
                "UPDATE usage SET used=used+? WHERE day=? AND used+?<=?",
                (credits, today, credits, self.limit),
            ).rowcount:
                raise RouteError("quota")


def decode(data, waypoints):
    """Preserve the original per-leg geometry and measurements, never draw a connector."""
    feature = data["features"][0]
    geom = feature["geometry"]
    coords = geom["coordinates"]
    if geom["type"] == "LineString":
        coords = [coords]
    elif geom["type"] != "MultiLineString":
        raise RouteError("provider")
    legs = feature["properties"]["legs"]
    if len(coords) != len(legs) or len(legs) != len(waypoints) - 1:
        raise RouteError("provider")
    decoded = []
    for i, (part, leg) in enumerate(zip(coords, legs)):
        p = [(float(x), float(y)) for x, y, *_ in part]
        m, s = round(leg["distance"]), round(leg["time"])
        if (
            len(p) < 2
            or len(p) > 50000
            or m < 3
            or s < 1
            or any(not 121.25 < x < 121.85 or not 24.8 < y < 25.4 for x, y in p)
            or distance(p[0], waypoints[i]) > LIMIT
            or distance(p[-1], waypoints[i + 1]) > LIMIT
        ):
            raise RouteError("provider")
        ticks = sorted(
            {
                k
                for step in leg.get("steps", [])
                if isinstance((k := step.get("from_index")), int) and 0 < k < len(p) - 1
            }
        )
        decoded.append({"p": p, "m": m, "s": s, "ticks": ticks})
    return decoded


class Geoapify:
    def __init__(self, key, limit, directory=ROOT / ".run"):
        self.key = key
        self.quota = Budget(limit, directory)
        self.lock = Lock()
        self.next_send = 0
        self.cache = OrderedDict()

    def fetch(self, points):
        query = urlencode(
            {
                "waypoints": "|".join(f"{lat:.6f},{lon:.6f}" for lon, lat in points),
                "mode": "walk",
                "format": "geojson",
                "apiKey": self.key,
            }
        )
        opener = build_opener(NoRedirect)
        with opener.open(
            "https://api.geoapify.com/v1/routing?" + query, timeout=6
        ) as response:
            return decode(json.loads(response.read(4_000_000)), points)

    def request(self, points):
        key = tuple(points)
        if key in self.cache:
            expires, result = self.cache.pop(key)
            if expires > time.monotonic():
                self.cache[key] = expires, result
                return result
        self.quota.reserve(len(points) - 1)
        time.sleep(max(0, self.next_send - time.monotonic()))
        self.next_send = time.monotonic() + 0.26
        result = self.fetch(points)
        self.cache[key] = (time.monotonic() + 900, result)
        if len(self.cache) > 128:
            self.cache.popitem(last=False)
        return result

    def route(self, points):
        if not self.lock.acquire(timeout=1):
            raise RouteError("busy")
        try:
            direct = self.request([points[0], points[-1]])[0]
            legs = [] if len(points) == 2 else self.request(points)
            if legs and (
                legs[0]["p"][-1] != legs[1]["p"][0]
                or legs[0]["p"][0] != direct["p"][0]
                or legs[1]["p"][-1] != direct["p"][-1]
            ):
                raise RouteError("mismatch")
            snapped = [
                direct["p"][0],
                *([legs[0]["p"][-1]] if legs else []),
                direct["p"][-1],
            ]
            return {
                "provider": "geoapify",
                "direct": direct,
                "legs": legs,
                "gaps": [round(distance(a, b)) for a, b in zip(points, snapped)],
            }
        except HTTPError as error:
            raise RouteError("http" + str(error.code)) from None
        except (
            HTTPException,
            OSError,
            AttributeError,
            ValueError,
            TypeError,
            KeyError,
            IndexError,
            OverflowError,
            sqlite3.Error,
        ):
            raise RouteError("provider") from None
        finally:
            self.lock.release()
