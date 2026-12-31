"""Offline checks for the optional Taipei host. Never use a real .env or HTTP client."""

import io
import json
import sqlite3
import unittest
import zipfile
from contextlib import closing
from datetime import UTC, datetime
from itertools import pairwise
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import parse_qs, urlencode, urlsplit

from host import providers
from host.city import CITY, distance
from host.walking import LIMIT, RouteError, WalkGraph

KEY = "routeprint-FAKE-key-for-tests"
A = (121.520306, 25.052858)
B = (121.519801, 25.054922)
C = (121.520588, 25.057499)

# Fixed public street coordinates, independent of SQLite ids or POI rankings.
DISTRICTS = {
    "松山區": (121.563203, 25.051633),
    "信義區": (121.565459, 25.041408),
    "大安區": (121.542000, 25.033602),
    "中山區": (121.533047, 25.058102),
    "中正區": (121.523009, 25.045097),
    "大同區": C,
    "萬華區": (121.499530, 25.035484),
    "文山區": (121.540693, 24.992133),
    "南港區": (121.606357, 25.051911),
    "內湖區": (121.575800, 25.080130),
    "士林區": (121.525966, 25.094106),
    "北投區": (121.498119, 25.132327),
}


def response(*parts, single=False):
    """Synthetic provider fixture. The reported distance/time come from each leg."""
    return {
        "features": [
            {
                "geometry": {
                    "type": "LineString" if single else "MultiLineString",
                    "coordinates": parts[0] if single else parts,
                },
                "properties": {
                    "legs": [
                        {
                            "distance": 230.4 + i,
                            "time": 187.6 + i,
                            "steps": [{"from_index": j} for j in (0, 1, 1, 2)],
                        }
                        for i in range(len(parts))
                    ]
                },
            }
        ]
    }


class WalkingTests(unittest.TestCase):
    def test_no_connector_between_adjacent_but_disconnected_paths(self):
        # The two one-way edges are separated by only a few metres.
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "fixture.sqlite"
            with closing(sqlite3.connect(path)) as db, db:
                db.execute("CREATE TABLE graph(u,v,x1,y1,x2,y2,cost)")
                db.executemany(
                    "INSERT INTO graph VALUES(?,?,?,?,?,?,?)",
                    [
                        (1, 2, 121.51, 25.05, 121.511, 25.05, 101),
                        (3, 4, 121.51105, 25.05, 121.512, 25.05, 96),
                    ],
                )
            graph = WalkGraph(path)
            first, last = (121.5102, 25.05), (121.5109, 25.05)
            self.assertGreater(graph.route([first, last])["direct"]["m"], 0)
            with self.assertRaisesRegex(RouteError, "unreachable"):
                graph.route([last, first])
            with self.assertRaisesRegex(RouteError, "unreachable"):
                graph.route([first, (121.5115, 25.05)])
            with self.assertRaisesRegex(RouteError, "far"):
                graph.route([first, (121.55, 25.05)])


class ProviderTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        opener = patch.object(providers, "build_opener")
        self.open = opener.start().return_value.open
        self.addCleanup(opener.stop)

    def test_quota_rolls_over_at_utc_midnight(self):
        budget = providers.Budget(3, self.directory)
        with patch.object(providers, "datetime") as clock:
            clock.now.return_value = datetime(2026, 12, 31, 23, 59, tzinfo=UTC)
            budget.reserve(2)
            with self.assertRaisesRegex(RouteError, "quota"):
                budget.reserve(2)
            budget.reserve(1)
            clock.now.return_value = datetime(2027, 1, 1, tzinfo=UTC)
            budget.reserve(3)
            with self.assertRaisesRegex(RouteError, "quota"):
                budget.reserve(1)

    def test_decode_and_waypoint_order(self):
        self.open.return_value = io.BytesIO(
            json.dumps(response([A, B, C], single=True)).encode()
        )
        provider = providers.Geoapify(KEY, 1, self.directory)
        result = provider.route([A, C])
        params = parse_qs(urlsplit(self.open.call_args.args[0]).query)
        self.assertEqual(params["mode"], ["walk"])
        self.assertEqual(
            params["waypoints"], ["25.052858,121.520306|25.057499,121.520588"]
        )
        self.assertEqual(result["provider"], "geoapify")
        self.assertEqual(
            result["direct"], {"p": [A, B, C], "ticks": [1], "m": 230, "s": 188}
        )
        self.assertNotIn(KEY, json.dumps(result))

    def test_detour_reuses_direct_and_caps_spending_across_restarts(self):
        provider = providers.Geoapify(KEY, 3, self.directory)
        self.open.side_effect = [
            io.BytesIO(json.dumps(body).encode())
            for body in (response([A, C]), response([A, B], [B, C]))
        ]
        with patch.object(providers.time, "sleep"):
            provider.route([A, C])
            detour = provider.route([A, B, C])
            self.assertEqual(detour["legs"][0]["p"][-1], detour["legs"][1]["p"][0])
            self.assertEqual(detour, provider.route([A, B, C]))
        self.assertEqual(self.open.call_count, 2)
        restarted = providers.Geoapify(KEY, 3, self.directory)
        with self.assertRaisesRegex(RouteError, "quota"):
            restarted.route([C, A])
        self.assertEqual(self.open.call_count, 2)

    def test_wrong_geometry_and_disconnected_provider_legs_are_rejected(self):
        for data in (response([A]), response([A, (0, 0), C]), response([A, B], [B, C])):
            with self.assertRaises(RouteError):
                providers.decode(data, [A, C])
        gap = (B[0] + 0.0002, B[1])
        self.open.side_effect = [
            io.BytesIO(json.dumps(body).encode())
            for body in (response([A, C]), response([A, B], [gap, C]))
        ]
        with patch.object(providers.time, "sleep"), self.assertRaises(RouteError):
            providers.Geoapify(KEY, 3, self.directory).route([A, B, C])


@unittest.skipUnless(
    all(
        (CITY / f).is_file() for f in ("districts.json", "search.sqlite", "osm.sqlite")
    ),
    "Build the optional Taipei datasets to run host integration tests.",
)
class TaipeiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # host.app instantiates its WSGI application on import. Patch before import
        # to avoid loading any developer or deployment configuration.
        with patch.object(providers, "config", return_value=("", 0)):
            from host import app
        app.config = providers.config
        cls.module = app
        cls.app = app.application
        block = patch.object(
            providers, "build_opener", side_effect=AssertionError("offline only")
        )
        block.start()
        cls.addClassCleanup(block.stop)

    def request(self, path, *, params=None, points=None, status=200, **headers):
        body = b"" if points is None else json.dumps({"points": points}).encode()
        env = {
            "REQUEST_METHOD": "POST" if body else "GET",
            "PATH_INFO": path,
            "QUERY_STRING": urlencode(params or {}),
            "wsgi.input": io.BytesIO(body),
            "CONTENT_TYPE": "application/json",
            "CONTENT_LENGTH": str(len(body)),
            "HTTP_HOST": "test.local",
            **headers,
        }
        meta = []
        raw = b"".join(
            self.app(env, lambda code, fields: meta.append((code, dict(fields))))
        )
        self.assertNotIn(KEY.encode(), raw)
        self.assertNotIn(KEY, repr(meta))
        self.assertEqual(int(meta[0][0].split()[0]), status, raw[:200])
        self.assertEqual(meta[0][1]["Cache-Control"], "no-store")
        return json.loads(raw)

    def test_source_download_only_includes_public_material(self):
        with zipfile.ZipFile(io.BytesIO(self.module.source_archive())) as archive:
            self.assertEqual(
                set(archive.namelist()),
                {
                    "LICENSE",
                    "THIRD_PARTY.md",
                    "repro/CITY.md",
                    "repro/CIVIC.md",
                    "repro/build_city.py",
                    "repro/build_civic.py",
                    "repro/build_data.sh",
                    "host/__init__.py",
                    "host/city.py",
                },
            )
            self.assertIn(b"MIT License", archive.read("LICENSE"))
            self.assertIn(b"ODbL", archive.read("repro/CITY.md"))
            self.assertIn(
                b"https://data.gov.tw/license", archive.read("repro/CIVIC.md")
            )

    def test_search_public_places_and_normalised_addresses(self):
        for queries, wanted, district in (
            (("台北101", "Taipei 101"), "101", "信義區"),
            (("大安森林公園", "Daan Park"), "大安森林公園", "大安區"),
            (
                ("捷運中山站四號出口", "中山站出口4", "Zhongshan Exit 4"),
                "中山站4號出口",
                "大同區",
            ),
            (("台北車站M5", "臺北車站Ｍ５"), "車站M5", "中正區"),
            (
                ("臺北市信義區信義路５段７號", "信義路五段七號"),
                "信義路五段7號",
                "信義區",
            ),
            (
                ("台北市中山區中山北路二段十一巷一號", "中山北路2段11巷1號"),
                "中山北路二段11巷1號",
                "中山區",
            ),
            (
                ("信義路５段１００-１", "信義路五段100號之1"),
                "信義路五段100之1號",
                "信義區",
            ),
        ):
            for query in queries:
                with self.subTest(query=query):
                    rows = self.request("/api/search", params={"q": query})
                    self.assertTrue(
                        any(
                            wanted in r["name"] and r["district"] == district
                            for r in rows
                        )
                    )
        self.assertEqual(
            self.request("/api/search", params={"q": "不存在的測試位置12345"}), []
        )

    def test_pick_and_walk_in_each_district(self):
        for district, (x, y) in DISTRICTS.items():
            with self.subTest(district=district):
                place = self.request("/api/locate", params={"lon": x, "lat": y})
                self.assertTrue(place["inside"])
                self.assertEqual(place["district"], district)
                self.assertTrue(place["name"])
                points = [(x, y), (x + 0.001, y + 0.001)]
                result = self.request("/api/route", points=points)
                self.assertEqual(result["provider"], "local")
                path = result["direct"]["p"]
                self.assertGreaterEqual(len(path), 2)
                for p, snapped in zip(points, [path[0], path[-1]]):
                    self.assertLessEqual(distance(p, snapped), LIMIT)
                length = sum(distance(a, b) for a, b in pairwise(path))
                self.assertGreater(length, 0)
                self.assertAlmostEqual(result["direct"]["m"], length, delta=1)

    def test_picker_and_poster_layers(self):
        bbox = "121.559,25.031,121.570,25.039"
        pick = self.request("/api/map", params={"bbox": bbox, "purpose": "pick"})
        self.assertTrue(pick["boundary"])
        self.assertTrue(pick["labels"])
        poster = self.request("/api/map", params={"bbox": bbox})
        self.assertTrue(poster["roads"])
        self.assertTrue(poster["buildings"])
        self.assertNotIn("boundary", poster)

    def test_reject_invalid_before_external_lookup(self):
        outside = (121.46, 25.01)
        self.assertFalse(
            self.request("/api/locate", params={"lon": outside[0], "lat": outside[1]})[
                "inside"
            ]
        )
        with patch.object(self.app, "geo") as geo:
            for points, error in (
                ([A, A], "same"),
                ([A, B, B], "same"),
                ([A, outside], "outside"),
            ):
                result = self.request("/api/route", points=points, status=422)
                self.assertEqual(result["error"], error)
            for points in ([A], [A, C, B, C], [A, [True, 25]], [A, [121.5, "25"]]):
                self.request("/api/route", points=points, status=400)
            self.request(
                "/api/route",
                points=[A, C],
                status=400,
                HTTP_ORIGIN="https://other.test",
            )
            geo.route.assert_not_called()

    def test_provider_error_falls_back_without_revealing_credentials(self):
        with TemporaryDirectory() as tmp, patch.object(self.module, "ROOT", Path(tmp)):
            geo = providers.Geoapify(KEY, 1, tmp)
            failure = TimeoutError(f"upstream failed with apiKey={KEY}")
            with (
                patch.object(self.app, "geo", geo),
                patch.object(geo, "fetch", side_effect=failure) as fetch,
            ):
                self.assertEqual(self.request("/api/status")["provider"], "geoapify")
                self.request("/.env", status=404)
                for reason in ("provider", "quota"):
                    result = self.request("/api/route", points=[A, B, C])
                    self.assertEqual(result["fallback"], reason)
                    self.assertEqual(result["provider"], "local")
                    first, second = result["legs"]
                    self.assertEqual(first["p"][-1], second["p"][0])
                    self.assertEqual(first["p"][0], result["direct"]["p"][0])
                    self.assertEqual(second["p"][-1], result["direct"]["p"][-1])
                fetch.assert_called_once()


if __name__ == "__main__":
    unittest.main()
