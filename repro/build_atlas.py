"""Build the Timeline drawing atlas from a Geofabrik Taiwan .osm.pbf (offline)."""

import argparse
import json
from collections import defaultdict
from pathlib import Path

import osmium
import shapely as geo

SCALE = 100_000
# Around Taiwan, 1° in the source is approximately 102–111 km.
M = 1 / 106_000
ROAD = {
    "motorway": 1,
    "trunk": 1,
    "primary": 2,
    "secondary": 2,
    "tertiary": 3,
    "unclassified": "local",
    "residential": "local",
}
TOWNS = {"city": 0, "town": 1, "suburb": 1, "village": 2, "neighbourhood": 2, "quarter": 2}
RAIL = {"rail", "subway", "light_rail", "tram", "narrow_gauge"}
STATION = {"station", "halt"}
TAGS = {
    "highway": ROAD,
    "place": [*TOWNS, "county"],
    "railway": RAIL | STATION,
    "natural": ["coastline", "water", "wood", "peak"],
    "waterway": ["river", "riverbank"],
    "leisure": ["park"],
    "landuse": ["forest", "residential", "commercial", "industrial", "reservoir"],
    "aeroway": ["aerodrome"],
    "tourism": ["attraction", "museum", "zoo", "theme_park"],
}


def label(tags):
    zh = (tags.get("name:zh-Hant") or tags.get("name:zh") or tags.get("name") or "").strip()
    if not zh or len(zh) > 16 or not any("\u3400" <= ch <= "\u9fff" for ch in zh):
        return
    en = tags.get("name:en", "").strip()
    if len(en) > 48 or en == zh:
        en = ""
    rank = TOWNS.get(tags.get("place"))
    # Some townships (including Green Island) have a county-tagged centre node.
    if tags.get("place") == "county" and zh.endswith("鄉"):
        rank = 1
    if rank is not None:
        if rank == 1 and zh.endswith("市"):
            rank = 0
        if rank == 1 and not zh.endswith(("區", "鄉", "鎮")):
            rank = 2
        return rank, zh, en
    if tags.get("railway") in STATION:
        if not zh.endswith("站"):
            zh += "站"
        if en and not en.lower().endswith("station"):
            en += " Station"
    else:
        landmark = (
            (tags.get("aeroway") == "aerodrome" and "iata" in tags)
            or tags.get("tourism") in TAGS["tourism"]
            or tags.get("natural") in ("peak", "water")
            or tags.get("leisure") == "park"
        )
        if not landmark or not any(key in tags for key in ("wikidata", "wikipedia", "iata")):
            return
    return 3, zh, en


def path_type(t):
    if t.get("natural") == "coastline":
        return 0
    if t.get("waterway") == "river":
        return 5
    if t.get("railway") in RAIL and not t.get("service"):
        return 4
    road = ROAD.get(t.get("highway"))
    if road is None or t.get("area") == "yes" or t.get("access") in ("no", "private"):
        return
    if road == "local":
        name = t.get("name:zh", t.get("name", ""))
        if "ref" not in t and (not name or "巷" in name or "弄" in name or "街" in name):
            return
        return "local", name
    return road


def polygon_type(t):
    if (
        t.get("natural") == "water"
        or t.get("landuse") == "reservoir"
        or t.get("waterway") == "riverbank"
    ):
        return 6
    if t.get("leisure") == "park":
        return 7
    if t.get("landuse") == "forest" or t.get("natural") == "wood":
        return "wood"
    if t.get("landuse") in ("residential", "commercial", "industrial"):
        return 8


def read(source):
    osm = (
        osmium.FileProcessor(source)
        .with_locations("sparse_mem_array")
        .with_areas()
        .with_filter(osmium.filter.TagFilter(*sorted((k, v) for k, vs in TAGS.items() for v in vs)))
    )
    wkb = osmium.geom.WKBFactory()
    shapes = defaultdict(list)
    labels = []
    for obj in osm:
        tags = obj.tags
        if obj.is_way():
            layer = path_type(tags)
            if layer is not None:
                try:
                    shapes[layer].append(geo.from_wkb(wkb.create_linestring(obj)))
                except (RuntimeError, geo.errors.GEOSException):
                    continue
        elif obj.is_node():
            if entry := label(tags):
                labels.append((entry, obj.location.lon, obj.location.lat))
        elif obj.is_area():
            layer = polygon_type(tags)
            entry = label(tags)
            if layer is None and not entry:
                continue
            try:
                shape = geo.from_wkb(wkb.create_multipolygon(obj))
            except (RuntimeError, geo.errors.GEOSException):
                continue
            if entry:
                p = shape.representative_point()
                labels.append((entry, p.x, p.y))
            if layer is not None:
                shapes[layer].extend(shape.geoms)
    return shapes, labels


def joined(ways):
    return geo.get_parts(geo.line_merge(geo.multilinestrings(ways)))


def flat(layer, path):
    row = [layer]
    for x, y in path.coords:
        point = [round(x * SCALE), round(y * SCALE)]
        if point != row[-2:]:
            row.extend(point)
    return row


def rings(shape):
    """Cut through large holes to give Canvas a list of independent filled rings."""
    if not isinstance(shape, geo.Polygon):
        for poly in getattr(shape, "geoms", ()):
            yield from rings(poly)
        return
    for interior in shape.interiors:
        hole = geo.Polygon(interior)
        if hole.area < 50_000 * M * M:
            continue
        x0, y0, x1, y1 = shape.bounds
        mid = hole.representative_point().x
        for a, b in ((x0, mid), (mid, x1)):
            yield from rings(geo.intersection(shape, geo.box(a, y0, b, y1), grid_size=1 / SCALE))
        return
    if not shape.is_empty and shape.area >= 500 * M * M:
        yield geo.orient_polygons(shape).exterior


def features(shapes):
    # Keep only closed coastlines. The one mainland fragment north of Kinmen
    # is outside this layer's extent and belongs to the world basemap.
    islands = []
    for coast in joined(shapes[0]):
        if coast.is_closed:
            island = geo.Polygon(coast)
            if island.area >= 5_000 * M * M:
                for ring in rings(geo.set_precision(island.simplify(15 * M), 1 / SCALE)):
                    islands.append(geo.Polygon(ring))
                    yield flat(9, ring)
    land = geo.union_all(islands)
    if land.area < 3:
        raise ValueError("Incomplete coastline in Taiwan extract")
    geo.prepare(land)
    # Line simplification in approximate metres; merged endpoints are retained.
    for layer, tolerance in [(1, 12), (2, 16), (3, 22), (4, 11), (5, 33)]:
        for line in joined(shapes[layer]):
            # The PBF can also include river segments on the far side of the strait.
            if layer == 5 and not land.intersects(line):
                continue
            if line.length >= 10 * M:
                yield flat(layer, line.simplify(tolerance * M, preserve_topology=False))
    for k, ways in shapes.items():
        if isinstance(k, tuple):
            for line in joined(ways):
                if line.length >= 800 * M:
                    yield flat(3, line.simplify(25 * M, preserve_topology=False))
    for layer, minimum, tolerance in [
        (6, 50000, 32),
        (7, 14000, 17),
        (8, 70000, 75),
        ("wood", 1_500_000, 160),
    ]:
        selected = [p for p in shapes[layer] if p.area >= minimum * M * M]
        if layer == "wood":
            selected = geo.get_parts(geo.union_all(selected))
        for poly in selected:
            for ring in rings(geo.set_precision(poly.simplify(tolerance * M), 1 / SCALE)):
                yield flat(7 if layer == "wood" else layer, ring)


def places(labels):
    seen = defaultdict(list)
    rows = []
    for (rank, zh, en), x, y in sorted(labels, key=lambda v: (v[0][0], not v[0][2])):
        key = zh.replace("台", "臺").replace("車站", "站")
        if any((x - i) ** 2 + (y - j) ** 2 < (850 * M) ** 2 for i, j in seen[key]):
            continue
        seen[key].append((x, y))
        rows.append([rank, round(x * SCALE), round(y * SCALE), zh, en])
    return rows


def build(shapes, labels):
    lines = []
    seen = set()
    for row in features(shapes):
        if len(row) < (9 if row[0] >= 6 else 5):
            continue
        # Opposite carriageways occasionally coincide after simplification.
        points = tuple(zip(row[1::2], row[2::2]))
        key = row[0], min(points, points[::-1])
        if key not in seen:
            seen.add(key)
            lines.append(row)
    return {"scale": SCALE, "lines": lines, "places": places(labels)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    data = build(*read(args.pbf))
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(payload)
    print(
        f"{len(data['lines']):,} features, {len(data['places']):,} labels, {len(payload):,} bytes."
    )


if __name__ == "__main__":
    main()
