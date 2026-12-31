"""Taipei lookup and vector layers. Only the rebuild command writes the indexes."""

import itertools
import json
import math
import re
import sqlite3
import unicodedata
from collections import defaultdict
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CITY = ROOT / "city"
X, Y = 100880, 110780
DIGITS = "零一二三四五六七八九"


def connect(path):
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)


def number(match):
    digits = match.group()
    if not any(c in digits for c in "十百千"):
        return "".join(str(DIGITS.index(c)) for c in digits)
    current = None
    value = 0
    units = {"十": 10, "百": 100, "千": 1000}
    for c in digits:
        if c in units:
            value += (current if current is not None else 1) * units[c]
            current = None
        else:
            current = DIGITS.index(c)
    return str(value + (current or 0))


def norm(text):
    text = unicodedata.normalize("NFKC", text).casefold().replace("臺", "台")
    text = re.sub(r"(?<=\d)-(?=\d)", "之", text.replace("號之", "之"))
    text = re.sub(r"[\s.,·，()（）・/、\-—]+", "", text)
    text = re.sub(r"出口([a-z]?[零一二三四五六七八九十\d]+[a-z]?)$", r"\1號出口", text)
    text = re.sub("[零一二三四五六七八九十百千]+(?=[段巷弄號之])", number, text)
    text = re.sub(r"(?<=之)[零一二三四五六七八九十百千]+$", number, text)
    return re.sub(r"(\d+)之(\d+)號?$", r"\1之\2號", text)


class Boundary:
    """Latitude buckets keep point-in-polygon checks cheap at index time."""

    def __init__(self, path):
        self.polys = json.loads(path.read_text())
        self.segments = defaultdict(list)
        self.display = []
        for district, rings in self.polys.items():
            for ring in rings:
                self.display.append(ring[:: max(1, len(ring) // 320)] + [ring[0]])
                for (a, b), (c, d) in zip(ring, ring[1:] + ring[:1]):
                    if b == d:
                        continue
                    for bucket in range(
                        int(min(b, d) * 1000), int(max(b, d) * 1000) + 1
                    ):
                        self.segments[bucket].append((a, b, c, d, district))

    def district(self, lon, lat):
        if not 121.4 < lon < 121.71 or not 24.93 < lat < 25.24:
            return ""
        matches = set()
        for a, b, c, d, district in self.segments.get(int(lat * 1000), ()):
            if (b > lat) != (d > lat) and lon < (c - a) * (lat - b) / (d - b) + a:
                matches.symmetric_difference_update((district,))
        return min(matches) if matches else ""


def distance(a, b):
    return math.hypot((a[0] - b[0]) * X, (a[1] - b[1]) * Y)


def lookup_variants(name):
    if not name:
        return set()
    key = norm(name)
    return {key, key.removeprefix("捷運"), key.removeprefix("台北市")}


def make_index(directory=CITY):
    boundary = Boundary(directory / "districts.json")
    tmp = directory / "search.tmp"
    with closing(sqlite3.connect(tmp)) as db:
        db.executescript("""
            PRAGMA journal_mode=OFF;
            PRAGMA synchronous=OFF;
            DROP TABLE IF EXISTS items;
            DROP TABLE IF EXISTS terms;
            DROP TABLE IF EXISTS locations;
            DROP TABLE IF EXISTS metadata;
            CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT);
            CREATE TABLE items(id INTEGER PRIMARY KEY, name, en, kind, x, y, district, source, rank);
            CREATE TABLE terms(k TEXT, ref INTEGER);
            CREATE VIRTUAL TABLE locations USING rtree(id,minx,maxx,miny,maxy);
        """)

        # The public index is also a standalone download. Retain its source
        # notices even when it is separated from the application and README.
        notice = (ROOT / "repro/CIVIC.md").read_text(encoding="utf-8")
        db.executemany(
            "INSERT INTO metadata VALUES (?,?)",
            [
                (
                    "credit",
                    "© OpenStreetMap contributors · https://www.openstreetmap.org/copyright",
                ),
                ("license", "ODbL 1.0"),
                ("license_url", "https://opendatacommons.org/licenses/odbl/1-0/"),
                ("civic", notice.partition("## 單獨重建")[0].strip()),
            ],
        )

        def add(name, en, kind, x, y, aliases, source, district):
            district = district or boundary.district(x, y)
            if not name or not district:
                return
            rank = {"mrt": 2, "park": 3, "address": 9}.get(source, 5)
            if kind in (
                "捷運站",
                "車站",
                "地標",
                "景點",
                "博物館",
                "大學",
            ) or name.endswith(("紀念堂", "車站", "捷運站")):
                rank = 1
            if kind == "公車站":
                rank = 8
            if kind in ("學校", "商場", "道路"):
                rank = 4
            ref = db.execute(
                "INSERT INTO items VALUES(NULL,?,?,?,?,?,?,?,?)",
                (name, en or "", kind, x, y, district, source, rank),
            ).lastrowid
            keys = lookup_variants(name) | lookup_variants(en)
            if source != "address":
                for alias in re.split("[;；\\s]+", aliases or ""):
                    if alias.isdigit():
                        continue
                    keys.update(lookup_variants(alias))
                if source == "mrt":
                    keys.update(
                        k.replace("站", "").replace("出口", "").replace("號", "")
                        for k in list(keys)
                    )
                if name.endswith("站"):
                    keys.add(norm(name[:-1]))
                db.execute("INSERT INTO locations VALUES(?,?,?,?,?)", (ref, x, x, y, y))
            db.executemany(
                "INSERT INTO terms VALUES(?,?)", ((k, ref) for k in sorted(keys) if k)
            )

        with closing(connect(directory / "osm.sqlite")) as osm:
            for row in osm.execute("SELECT name,en,kind,lon,lat,aliases FROM pois"):
                add(*row, "osm", "")
        with closing(connect(directory / "civic.sqlite")) as civic:
            for row in civic.execute(
                "SELECT name,en,kind,lon,lat,aliases,source,district FROM places"
            ):
                add(*row)
        db.execute("CREATE INDEX prefix ON terms(k,ref)")
        db.commit()
        print(
            "Indexed:",
            db.execute("SELECT source, count(*) FROM items GROUP BY source").fetchall(),
        )
    tmp.replace(directory / "search.sqlite")


class City:
    def __init__(self, directory=CITY):
        self.directory = directory
        self.boundary = Boundary(directory / "districts.json")

    def search(self, q):
        key = norm(q)
        district = ""
        # 台北市政府 and 台北市立… are also legitimate landmark names.
        for d in self.boundary.polys:
            if key.removeprefix("台北市").startswith(d):
                district = d
                key = key.removeprefix("台北市")[len(d) :]
                break
        if not key:
            return []
        terms = [key]
        for prefix in ("台北市", "捷運"):
            if key.startswith(prefix) and len(key) > len(prefix):
                terms.append(key[len(prefix) :])
        rows = {}
        with closing(connect(self.directory / "search.sqlite")) as db:
            for i, term in enumerate(terms):
                sql = """SELECT i.*,t.k FROM terms t JOIN items i ON i.id=t.ref
                    WHERE t.k>=? AND t.k<?"""
                args = [term, term + "\U0010ffff"]
                if district:
                    sql += " AND i.district=?"
                    args.append(district)
                for ident, name, en, kind, x, y, d, source, rank, k in db.execute(
                    sql + " LIMIT 1800", args
                ):
                    match = norm(name)
                    priority = (
                        0 if match == term else 1 if match.startswith(term) else 2
                    )
                    if kind == "公車站":
                        priority += 3
                    score = (
                        k != term,
                        i,
                        priority,
                        rank,
                        len(k),
                        len(name),
                        name,
                        ident,
                    )
                    if ident not in rows or score < rows[ident][0]:
                        rows[ident] = score, name, en, kind, x, y, d, source
            if not rows and len(key) >= 2:
                args = [key]
                sql = """SELECT id,name,en,kind,x,y,district,source,rank FROM items
                       WHERE source!='address' AND instr(lower(replace(name,'臺','台'))||lower(en),?)>0"""
                if district:
                    sql += " AND district=?"
                    args.append(district)
                for ident, name, en, kind, x, y, d, source, rank in db.execute(
                    sql + " LIMIT 120", args
                ):
                    rows[ident] = (
                        (True, 0, rank, True, len(name), 0, name, ident),
                        name,
                        en,
                        kind,
                        x,
                        y,
                        d,
                        source,
                    )
        found = []
        for score, name, en, kind, x, y, d, source in sorted(rows.values()):
            if any(
                norm(r["name"]) == norm(name)
                and distance((x, y), (r["lon"], r["lat"])) < 80
                for r in found
            ):
                continue
            found.append(
                {
                    "id": "city-" + str(score[-1]),
                    "name": name,
                    "en": en or name,
                    "detail": d + " · " + kind,
                    "district": d,
                    "kind": kind,
                    "lon": x,
                    "lat": y,
                    "source": source,
                }
            )
            if len(found) >= 16:
                break
        return found

    def locate(self, x, y):
        district = self.boundary.district(x, y)
        if not district:
            return {"inside": False, "name": "", "district": ""}
        best, name = 125, ""
        with closing(connect(self.directory / "osm.sqlite")) as db:
            for n, p in db.execute(
                """SELECT n,p FROM roads_idx s JOIN roads r ON r.id=s.id WHERE
                s.minx<? AND s.maxx>? AND s.miny<? AND s.maxy>? AND r.n!=''""",
                (x + 0.0015, x - 0.0015, y + 0.0015, y - 0.0015),
            ):
                pts = json.loads(p)
                for a, b in itertools.pairwise(pts):
                    ax, ay = (a[0] - x) * X, (a[1] - y) * Y
                    dx, dy = (b[0] - a[0]) * X, (b[1] - a[1]) * Y
                    f = max(0, min(1, -(dx * ax + dy * ay) / (dx * dx + dy * dy or 1)))
                    m = math.hypot(ax + dx * f, ay + dy * f)
                    if m < best:
                        best, name = m, n
        return {"inside": True, "name": name or district, "district": district}

    def layers(self, bbox, pick):
        west, south, east, north = bbox
        width = max((east - west) * X, (north - south) * Y)
        args = (east, west, north, south)
        data = {"roads": [], "buildings": [], "parks": [], "water": [], "labels": []}
        # Show local alley and building detail at walking scale; avoid sending
        # every footprint in the city to a phone for the city-wide overview.
        detail = width < (3600 if pick else 6000)
        highway = ""
        if width > 10000:
            highway = (
                " AND r.k IN ('motorway','trunk','primary','secondary','tertiary')"
            )
        elif width > 4700:
            highway = " AND r.k IN ('motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street')"
        spatial = "s.minx<=? AND s.maxx>=? AND s.miny<=? AND s.maxy>=?"
        with closing(connect(self.directory / "osm.sqlite")) as db:
            for k, n, p in db.execute(
                "SELECT k,n,p FROM roads_idx s JOIN roads r ON r.id=s.id WHERE "
                + spatial
                + highway,
                args,
            ):
                data["roads"].append({"k": k, "n": n or "", "p": json.loads(p)})
            large = (
                ""
                if detail
                else " AND r.k!='buildings' AND ((s.maxx-s.minx)+(s.maxy-s.miny))>0.00065"
            )
            for k, p in db.execute(
                "SELECT k,p FROM areas_idx s JOIN areas r ON r.id=s.id WHERE "
                + spatial
                + large,
                args,
            ):
                if k in ("buildings", "parks", "water"):
                    data[k].append(json.loads(p))
        if pick:
            data["boundary"] = self.boundary.display
            if width > 7500:
                for district, rings in self.boundary.polys.items():
                    ring = max(rings, key=len)
                    x = (min(p[0] for p in ring) + max(p[0] for p in ring)) / 2
                    y = (min(p[1] for p in ring) + max(p[1] for p in ring)) / 2
                    if self.boundary.district(x, y) == district:
                        data["labels"].append(
                            {"lon": x, "lat": y, "name": district, "kind": "行政區"}
                        )
            with closing(connect(self.directory / "search.sqlite")) as db:
                for name, x, y, kind in db.execute(
                    "SELECT name,x,y,kind FROM locations s JOIN items i ON i.id=s.id WHERE "
                    + spatial
                    + """ AND i.source='osm' AND kind NOT IN ('道路','公車站')
                          ORDER BY CASE kind WHEN '捷運站' THEN 0 WHEN '車站' THEN 0
                          WHEN '博物館' THEN 1 WHEN '景點' THEN 1 WHEN '商場' THEN 1
                          WHEN '公園' THEN 2 WHEN '咖啡廳' THEN 3 ELSE 4 END,
                          rank, i.id LIMIT 160""",
                    args,
                ):
                    data["labels"].append(
                        {"lon": x, "lat": y, "name": name, "kind": kind}
                    )
        data["detail"] = detail
        return data


if __name__ == "__main__":
    make_index()
