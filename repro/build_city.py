"""Build the Routeprint Taipei OSM database from an offline PBF and district outlines."""

import argparse
import collections
import contextlib
import hashlib
import itertools
import json
import math
import sqlite3
import tempfile
from pathlib import Path

import osmium
import shapely
from shapely.affinity import scale


def bounds(districts):
    rings = json.loads(districts.read_text(encoding="utf-8"))
    if len(rings) != 12:
        raise ValueError("expected 12 Taipei districts")
    city = shapely.union_all([shapely.Polygon(r) for d in rings.values() for r in d])
    if not city.is_valid or not 0.023 < city.area < 0.025:
        raise ValueError("expected valid Taipei district boundaries in WGS84")
    # Scale locally to metres so the buffer is uniform on both axes.
    metres = scale(city, 100880, 110780, origin=(0, 0))
    region = scale(metres.buffer(1000), 1 / 100880, 1 / 110780, origin=(0, 0))
    shapely.prepare(city)
    shapely.prepare(region)
    return city, region


def features(source, region):
    """Keep original OSM node IDs. Never join streets at visual crossings."""
    osm = (
        osmium.FileProcessor(source)
        .with_locations("sparse_mem_array")
        .with_areas()
        .with_filter(
            osmium.filter.KeyFilter(
                "highway",
                "foot",
                "access",
                "barrier",
                "entrance",
                "name",
                "name:zh",
                "name:zh-Hant",
                "building",
                "leisure",
                "landuse",
                "natural",
                "waterway",
                "railway",
            )
        )
    )
    x0, y0, x1, y1 = region.bounds
    wkb = osmium.geom.WKBFactory()
    for obj in osm:
        if obj.is_node():
            pos = obj.location
            if x0 <= pos.lon <= x1 and y0 <= pos.lat <= y1:
                yield "n", obj.id, dict(obj.tags), (pos.lon, pos.lat)
        elif obj.is_way() and "highway" in obj.tags and len(obj.nodes) >= 2:
            # Preserve shared IDs and dropped/missing nodes. No interpolation.
            nodes = [(n.ref, n.lon, n.lat) if n.location.valid() else None for n in obj.nodes]
            if any(v and x0 <= v[1] <= x1 and y0 <= v[2] <= y1 for v in nodes):
                yield "w", obj.id, dict(obj.tags), nodes
        elif obj.is_area():
            try:
                shape = shapely.from_wkb(wkb.create_multipolygon(obj))
            except (RuntimeError, shapely.errors.GEOSException):
                continue
            if shapely.intersects(region, shape):
                yield "a", obj.id, dict(obj.tags), shape


SCHEMA = """
PRAGMA journal_mode=OFF;
PRAGMA temp_store=MEMORY;
PRAGMA cache_size=-49152;
CREATE TABLE roads(id INTEGER PRIMARY KEY,k TEXT,n TEXT,p TEXT);
CREATE VIRTUAL TABLE roads_idx USING rtree(id,minx,maxx,miny,maxy);
CREATE TABLE areas(id INTEGER PRIMARY KEY,k TEXT,p TEXT);
CREATE VIRTUAL TABLE areas_idx USING rtree(id,minx,maxx,miny,maxy);
CREATE TABLE pois(id INTEGER PRIMARY KEY,name TEXT,en TEXT,kind TEXT,lon REAL,lat REAL,aliases TEXT);
CREATE TABLE graph(u INTEGER,v INTEGER,x1 REAL,y1 REAL,x2 REAL,y2 REAL,cost REAL,
                   PRIMARY KEY(u,v)) WITHOUT ROWID;
CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT);
"""
# Weighted metres are only used to select routes, never for the printed length.
WEIGHTS = {
    "footway": 1,
    "pedestrian": 1,
    "path": 1.04,
    "living_street": 1.06,
    "residential": 1.10,
    "service": 1.15,
    "cycleway": 1.15,
    "steps": 1.30,
    "unclassified": 1.20,
    "tertiary": 1.32,
    "secondary": 1.50,
    "primary": 1.68,
}
VISIBLE = WEIGHTS.keys() | {
    "motorway",
    "motorway_link",
    "trunk",
    "trunk_link",
    "tertiary_link",
    "secondary_link",
    "primary_link",
    "busway",
}
RESTRICTED = {
    "private",
    "no",
    "customers",
    "permit",
    "delivery",
    "employees",
    "agricultural",
    "forestry",
    "military",
    "residents",
    "emergency",
}
YES = {"yes", "true", "1"}
PUBLIC_FOOT = {"yes", "permissive", "designated", "official"}


def denied(tags):
    return (
        tags.get("foot") in RESTRICTED
        or tags.get("access") in RESTRICTED
        or tags.get("locked") in YES
        or tags.get("barrier") in {"wall", "fence", "hedge", "block", "retaining_wall"}
    )


def visible(tags):
    return (
        tags.get("highway") in VISIBLE
        and tags.get("area") != "yes"
        and tags.get("access") not in RESTRICTED
        and tags.get("service") != "parking_aisle"
        and tags.get("indoor", "no") == "no"
        and tags.get("location") != "underground"
        and not tags.get("level", "").startswith("-")
        and tags.get("tunnel", "no") in {"no", "building_passage"}
    )


def walkable(tags):
    h = tags["highway"]
    foot = tags.get("foot") in PUBLIC_FOOT
    if (
        h not in WEIGHTS
        or denied(tags)
        or tags.get("motorroad") in YES
        or tags.get("conveying", "no") != "no"
        or tags.get("access:conditional")
        or tags.get("foot:conditional")
    ):
        return False
    if h == "cycleway" and not foot:
        return False
    if h == "service" and tags.get("service") in {"driveway", "drive-through", "emergency_access"}:
        return False
    if not foot and (tags.get("sidewalk") == "separate" or tags.get("sidewalk:both") == "separate"):
        return False
    if h in {"primary", "secondary", "tertiary"} and not foot:
        # A major road centerline with no pedestrian evidence is a drawing only.
        return any(
            tags.get(k) in {"yes", "both", "left", "right"}
            for k in ("sidewalk", "sidewalk:both", "sidewalk:left", "sidewalk:right")
        )
    return True


def area_layer(t):
    if t.get("building", "no") not in {"no", "roof", "construction"}:
        return "buildings"
    if t.get("natural") == "water" or t.get("waterway") == "riverbank":
        return "water"
    if (
        t.get("landuse") in {"grass", "meadow", "forest", "village_green", "recreation_ground"}
        or t.get("leisure") in {"park", "garden", "nature_reserve", "common"}
        or t.get("natural") in {"wood", "shrubbery", "scrub"}
    ):
        return "parks"


def poi_kind(t):
    amenity = t.get("amenity")
    if t.get("railway") == "subway_entrance":
        return "捷運出口"
    if t.get("aerialway") == "station":
        return "纜車站"
    if t.get("railway") in {"station", "halt"}:
        return "捷運站" if t.get("station") == "subway" else "車站"
    if t.get("highway") == "bus_stop":
        return "公車站"
    if t.get("leisure") in {"park", "garden", "nature_reserve"}:
        return "公園"
    if t.get("tourism") == "museum":
        return "博物館"
    if t.get("tourism") in {"hotel", "hostel", "guest_house", "motel"}:
        return "旅宿"
    if (
        t.get("tourism") in {"attraction", "gallery", "viewpoint", "zoo", "theme_park"}
        or "historic" in t
    ):
        return "景點"
    if t.get("shop") == "mall":
        return "商場"
    if "shop" in t:
        return "商店"
    if amenity in {"restaurant", "fast_food", "food_court", "bar", "pub"}:
        return "餐飲"
    if amenity == "cafe":
        return "咖啡廳"
    if amenity in {"university", "college", "school", "kindergarten"}:
        return "學校"
    if amenity in {"cinema", "arts_centre", "theatre", "library"}:
        return "藝文"
    if amenity in {"hospital", "clinic", "pharmacy", "dentist"}:
        return "醫療"
    if amenity in {
        "marketplace",
        "place_of_worship",
        "townhall",
        "courthouse",
        "post_office",
        "community_centre",
        "bus_station",
        "bank",
    }:
        return "地標"
    if t.get("natural") in {"peak", "spring", "water"} or t.get("place") == "square":
        return "景點"
    if "office" in t or "building" in t:
        return "建物"
    if "leisure" in t or t.get("aeroway") == "aerodrome":
        return "地標"


def local_name(t):
    return (t.get("name:zh-Hant") or t.get("name:zh") or t.get("name") or "").strip()


def pieces(shape):
    """Cut large fills and polygons with holes into small hole-free rings.

    The browser assembles all same-layer rings into a single nonzero canvas fill.
    Cutting through a hole rather than storing a standalone interior ring keeps
    viewport queries correct even if other rings were culled by the server.
    """
    if shape.is_empty or shape.area < 4 / (100880 * 110780):
        return
    if not isinstance(shape, shapely.Polygon):
        for part in shape.geoms:
            yield from pieces(part)
        return
    west, south, east, north = shape.bounds
    if shape.interiors:
        x = shapely.Polygon(shape.interiors[0]).representative_point().x
        vertical = True
    elif max(east - west, north - south) > 0.02:
        x = (east + west) / 2
        vertical = east - west > north - south
    else:
        yield shape.exterior
        return
    y = (north + south) / 2
    if vertical:
        halves = [(west, south, x, north), (x, south, east, north)]
    else:
        halves = [(west, south, east, y), (west, y, east, north)]
    for rect in halves:
        yield from pieces(shapely.intersection(shape, shapely.box(*rect)))


class Extract:
    def __init__(self, db, city, region):
        self.db, self.city, self.region = db, city, region
        self.streets = {}
        self.blocked = set()
        self.entrances = set()
        self.positions = {}
        self.edges = {}
        self.parent = {}
        self.pois = set()

    def feature(self, table, tags, points):
        p = json.dumps(points, separators=(",", ":"))
        sql = f"INSERT INTO {table} VALUES (NULL," + ",".join("?" for _ in (*tags, p)) + ")"
        key = self.db.execute(sql, (*tags, p)).lastrowid
        x, y = zip(*points)
        self.db.execute(
            f"INSERT INTO {table}_idx VALUES (?,?,?,?,?)", (key, min(x), max(x), min(y), max(y))
        )

    def poi(self, t, kind, xy):
        name = local_name(t)
        if (
            not kind
            or not name
            or t.get("access") in RESTRICTED
            or t.get("foot") in RESTRICTED
            or not shapely.contains_xy(self.city, *xy)
        ):
            return
        en = t.get("name:en", "").strip()
        synonyms = [
            t.get(key)
            for key in (
                "name",
                "alt_name",
                "short_name",
                "official_name",
                "brand",
                "ref",
                "addr:street",
                "addr:housenumber",
            )
        ]
        if kind == "纜車站":
            synonyms.append(name)
            name = "貓空纜車" + name.removesuffix("站") + "站"
        if kind == "車站" and not name.endswith("站"):
            synonyms.append(name)
            name += "車站"
        if kind == "捷運站":
            if not name.endswith("站"):
                synonyms.append(name)
                name += "站"
            synonyms.append("捷運" + name)
        if kind == "捷運出口" and "站" not in name:
            return
        key = (name, round(xy[0], 5), round(xy[1], 5))
        if key in self.pois:
            return
        self.pois.add(key)
        aliases = " ".join(dict.fromkeys(v for v in synonyms if v and v not in (name, en)))
        self.db.execute(
            "INSERT INTO pois VALUES (NULL,?,?,?,?,?,?)",
            (name, en, kind, round(xy[0], 7), round(xy[1], 7), aliases),
        )

    def root(self, u):
        self.parent.setdefault(u, u)
        while self.parent[u] != u:
            self.parent[u] = self.parent[self.parent[u]]
            u = self.parent[u]
        return u

    def segment(self, a, b, t):
        u, x1, y1 = a
        v, x2, y2 = b
        if u in self.blocked or v in self.blocked or u == v or (x1, y1) == (x2, y2):
            return
        direction = t.get("oneway:foot")
        forward = direction != "-1" and t.get("foot:forward") not in RESTRICTED
        backward = direction not in YES and t.get("foot:backward") not in RESTRICTED
        if not forward and not backward:
            return
        self.positions[u] = (x1, y1)
        self.positions[v] = (x2, y2)
        self.parent[self.root(u)] = self.root(v)
        dx = (x2 - x1) * math.cos(math.radians((y1 + y2) / 2))
        weight = math.hypot(dx, y2 - y1) * 111195 * WEIGHTS[t["highway"]]
        for key, ok in (((u, v), forward), ((v, u), backward)):
            if ok:
                self.edges[key] = min(weight, self.edges.get(key, math.inf))

    def way(self, t, nodes):
        if not visible(t):
            return
        h, name = t["highway"], local_name(t)
        foot = walkable(t)
        # Keep one neighbouring node on each side of the region for drawing.
        # Use only original, consecutive inside nodes for walkable edges.
        xs = [n[1] if n else math.nan for n in nodes]
        ys = [n[2] if n else math.nan for n in nodes]
        inside = shapely.contains_xy(self.region, xs, ys)
        part = []
        for i, (a, b) in enumerate(itertools.pairwise(nodes)):
            if a and b and (inside[i] or inside[i + 1]):
                if not part:
                    part.append(a[1:])
                part.append(b[1:])
                if foot and inside[i] and inside[i + 1]:
                    self.segment(a, b, t)
            elif part:
                self.feature("roads", (h, name), part)
                part = []
        if part:
            self.feature("roads", (h, name), part)
        if name and h in WEIGHTS and not denied(t):
            # Label the longest named segment at a real position along it.
            for i, (a, b) in enumerate(itertools.pairwise(nodes)):
                if not (a and b and inside[i] and inside[i + 1]):
                    continue
                length = math.dist(a[1:], b[1:])
                if name in self.streets and self.streets[name][0] >= length:
                    continue
                mid = ((a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
                if shapely.contains_xy(self.city, *mid):
                    self.streets[name] = (length, t, mid)

    def polygon(self, t, shape):
        layer = area_layer(t)
        kind = poi_kind(t) if local_name(t) else None
        if not (layer or kind):
            return
        if not shape.is_valid:
            shape = shapely.make_valid(shape)
        if kind:
            # Prefer a tagged main entrance, otherwise use a point on the site.
            main = next(
                (tuple(xy) for xy in shapely.get_coordinates(shape) if tuple(xy) in self.entrances),
                None,
            )
            point = shape.representative_point()
            self.poi(t, kind, main or (point.x, point.y))
        if not layer:
            return
        if not shapely.contains(self.region, shape):
            shape = shapely.intersection(self.region, shape)
        for ring in pieces(shape):
            pts = list(ring.coords)
            if ring.is_ccw:
                pts.reverse()
            self.feature("areas", (layer,), pts)

    def build(self, features):
        for kind, ident, tags, geom in features:
            if kind == "n":
                # A customer-only main gate is a useful endpoint for the venue.
                # It must still be blocked as an edge for through traffic.
                if tags.get("entrance") == "main" and tags.get("access") in (
                    None,
                    "yes",
                    "permissive",
                    "customers",
                    "public",
                ):
                    self.entrances.add(geom)
                if denied(tags):
                    self.blocked.add(ident)
                elif local_name(tags):
                    self.poi(tags, poi_kind(tags), geom)
            elif kind == "w":
                self.way(tags, geom)
            else:
                self.polygon(tags, geom)
        for _, tags, point in self.streets.values():
            self.poi(tags, "道路", point)
        components = collections.Counter(self.root(i) for i in self.positions)
        main, size = components.most_common(1)[0]
        print(f"Largest pedestrian component: {size}/{len(self.positions)} nodes", flush=True)
        self.db.executemany(
            "INSERT INTO graph VALUES (?,?,?,?,?,?,?)",
            (
                (u, v, *self.positions[u], *self.positions[v], cost)
                for (u, v), cost in sorted(self.edges.items())
                if self.root(u) == main
            ),
        )


def build(source, districts, out):
    city, region = bounds(districts)
    with contextlib.closing(osmium.io.Reader(source)) as reader:
        timestamp = reader.header().get("osmosis_replication_timestamp")
    with source.open("rb") as f:
        sha = hashlib.file_digest(f, "sha256").hexdigest()
    print("OSM", timestamp, "SHA256", sha, flush=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        dest = Path(tmp) / "osm.sqlite"
        db = sqlite3.connect(dest)
        try:
            db.executescript(SCHEMA)
            db.executemany(
                "INSERT INTO metadata VALUES (?,?)",
                [
                    ("timestamp", timestamp),
                    ("sha256", sha),
                    ("source", "https://download.geofabrik.de/asia/taiwan.html"),
                    ("license", "ODbL 1.0"),
                    ("license_url", "https://opendatacommons.org/licenses/odbl/1-0/"),
                    (
                        "credit",
                        "© OpenStreetMap contributors · https://www.openstreetmap.org/copyright",
                    ),
                ],
            )
            Extract(db, city, region).build(features(source, region))
            db.commit()
            counts = {"roads": 30000, "areas": 30000, "pois": 20000, "graph": 200000}
            for table, minimum in counts.items():
                n = db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
                print(table, n)
                if n < minimum:
                    raise ValueError("suspiciously small table: " + table)
            if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise ValueError("SQLite integrity check failed")
        finally:
            db.close()
        print("Database ready", out, dest.stat().st_size, "bytes", flush=True)
        dest.replace(out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Geofabrik Taiwan OSM PBF")
    parser.add_argument("districts", type=Path, help="Taipei districts JSON in WGS84")
    parser.add_argument("output", type=Path, help="output SQLite database")
    args = parser.parse_args()
    if args.output.resolve() in (args.source.resolve(), args.districts.resolve()):
        parser.error("Input and output must be distinct")
    build(args.source, args.districts, args.output)
