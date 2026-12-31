#!/usr/bin/env python3
"""Rebuild the offline Timeline overview map. See WORLD.md for inputs and scope."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import shapefile
import shapely as geo

SCALE = 100_000
ROOT = Path(__file__).resolve().parents[1]
# Natural Earth, 1:10m. A source update must be reviewed before changing a digest.
DIGESTS = {
    "land": "e547d749445eaa0964aba76738090ec88f5e63c4585122170f98c67a7ea922dc",
    "lakes": "0803a06f9c3cb4671d89b68c48b142aad9366ba40f665245e12a913fbc61722a",
    "admin_0_boundary_lines_land": "16ead035f539c8b6c23650c5845d86ad3556553e7456bdf9b4730210f26aacbe",
    "admin_0_countries": "ce1ac7036499a0edd641fbc093cd209a98f96a49d2eca8480aaacad35138a7f6",
    "populated_places": "cd149186f03d2603e0410da399b980a4357d0ac32d3a2305a49ed3dffcc41d7b",
    "roads": "880b235383a1e1ccf33f4ea6f82b6755a2ffbce07e3974e412b43e88fe954ae9",
    "railroads": "0bce64d1bb7ce1178810f0a341322b0459acb0689a61016259ef38f75abed0a4",
}
EAST = geo.box(107, 18, 150, 48)
TRANSPORT = geo.box(73, 18, 150, 54)
# Keep the mainland Fujian coast. These small boxes also catch islets that
# Natural Earth's 1:10m administrative layer omits around Taiwan.
TAIWAN = geo.union_all([
    geo.box(119.25, 21.7, 122.1, 24.7), geo.box(120, 24.7, 122.1, 25.7),
    geo.box(118.2, 24.37, 118.48, 24.58), geo.box(119.89, 25.93, 120.03, 26.24),
    geo.box(120.45, 26.35, 120.52, 26.41),
])


def source(cache, layer):
    name = f"ne_10m_{layer}.zip"
    path = cache / name
    if not path.exists():
        category = "physical" if layer in ("land", "lakes") else "cultural"
        url = f"https://naturalearth.s3.amazonaws.com/10m_{category}/{name}"
        subprocess.run(["curl", "-fsSL", "--retry", "3", "--remove-on-error",
                        "--output", str(path), url], check=True)
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGESTS[layer]:
        raise ValueError(f"Unexpected Natural Earth archive: {path}")
    return shapefile.Reader(str(path))


def pack(kind, coords):
    points = [kind]
    for lon, lat in coords:
        xy = [round(lon * SCALE), round(lat * SCALE)]
        if points[-2:] != xy:
            points.extend(xy)
    return points


def coast_detail(polygon):
    """Preserve more vertices on the Pacific coast of Eurasia."""
    if EAST.contains(polygon):
        return polygon.simplify(.002)
    if not EAST.intersects(polygon):
        return polygon.simplify(.04)
    # Only the continental ring crosses the detail window. Simplify runs of
    # its boundary at their own resolution, preserving their common endpoints.
    points = list(polygon.exterior.coords)
    inside = geo.contains_xy(EAST, *zip(*points))
    start, result = 0, [points[0]]
    for i in range(1, len(points)):
        if inside[i] != inside[start] or i == len(points) - 1:
            run = geo.LineString(points[start:i+1]).simplify(.002 if inside[start] else .04)
            result.extend(run.coords[1:])
            start = i
    return geo.Polygon(result).buffer(0)


def land(cache, lines):
    with source(cache, "land") as reader:
        for row in reader.iterShapeRecords():
            if row.record.featurecla == "Null island":
                continue
            for g in geo.get_parts(geo.geometry.shape(row.shape.__geo_interface__)):
                if TAIWAN.contains(g) or (g.area < .004 and not EAST.intersects(g)):
                    continue
                # In this source the only interior ring is the Caspian Sea.
                for lake in g.interiors:
                    lines.append(pack(6, lake.simplify(.022).coords))
                for piece in geo.get_parts(coast_detail(g)):
                    ring = piece.exterior.coords
                    # Keep coast strokes independent of clipping edges. Chunk
                    # long lines for viewport culling and omit dateline seams.
                    run = []
                    for xy in ring:
                        if run and ((abs(xy[0]) > 179.99999 and xy[0] == run[-1][0])
                                    or max(xy[1], run[-1][1]) < -89.99):
                            if len(run) > 1:
                                lines.append(pack(0, run))
                            run = []
                        run.append(xy)
                        if len(run) == 128:
                            lines.append(pack(0, run))
                            run = [xy]
                    if len(run) > 1:
                        lines.append(pack(0, run))
                    if len(ring) < 4000 and piece.bounds[2] - piece.bounds[0] < 180:
                        lines.append(pack(9, ring))
                        continue
                    # Avoid a bounding box spanning most of the world when
                    # framing a short route. Only fills are split into strips.
                    for x in range(-180, 180, 30):
                        clipped = piece.intersection(geo.box(x, -90, x + 30, 90))
                        for part in geo.get_parts(clipped):
                            if part.area > 1e-8:
                                lines.append(pack(9, part.exterior.coords))


def details(cache, lines):
    with source(cache, "lakes") as reader:
        for row in reader.iterShapeRecords(fields=["scalerank"]):
            for g in geo.get_parts(geo.geometry.shape(row.shape.__geo_interface__)):
                regional = EAST.intersects(g)
                if not TAIWAN.contains(g) and (regional or row.record.scalerank <= 3):
                    lines.append(pack(6, g.simplify(.003 if regional else .03).exterior.coords))

    with source(cache, "admin_0_boundary_lines_land") as reader:
        for row in reader.iterShapeRecords(fields=["TYPE", "FEATURECLA"]):
            if row.record.TYPE != "Land" or row.record.FEATURECLA == "Overlay limit":
                continue
            for g in geo.get_parts(geo.line_merge(geo.geometry.shape(row.shape.__geo_interface__))):
                lines.append(pack(10, g.simplify(.008 if EAST.intersects(g) else .035).coords))

    for layer in ("roads", "railroads"):
        with source(cache, layer) as reader:
            for row in reader.iterShapeRecords(bbox=TRANSPORT.bounds):
                if layer == "roads":
                    kind = {"Major Highway": 1, "Road": 2, "Unknown": 3}.get(row.record.type)
                    if kind is None:
                        continue  # exclude ferries
                else:
                    kind = 4
                clipped = geo.geometry.shape(row.shape.__geo_interface__).intersection(TRANSPORT)
                for g in geo.get_parts(clipped):
                    if g.geom_type != "LineString" or TAIWAN.contains(g):
                        continue
                    # Include minor roads and branch lines in Japan and Korea.
                    if g.bounds[2] < 124 and (kind == 3 or (kind == 4 and row.record.scalerank > 8)):
                        continue
                    lines.append(pack(kind, g.simplify(.004 if g.bounds[2] >= 124 else .012).coords))


def labels(cache):
    countries, cities = [], []
    with source(cache, "admin_0_countries") as reader:
        for r in reader.iterRecords():
            if r.ADM0_A3 in ("TWN", "HKG", "MAC") or r.TYPE not in ("Sovereign country", "Country", "Sovereignty"):
                continue
            zh = {"CHN": "中國", "KOR": "韓國", "PRK": "北韓"}.get(r.ADM0_A3, r.NAME_ZHT)
            en = {"CHN": "China", "USA": "United States"}.get(r.ADM0_A3, r.NAME_EN)
            point = [4, round(r.LABEL_X * SCALE), round(r.LABEL_Y * SCALE), zh, en]
            countries.append((r.LABELRANK, point))
    with source(cache, "populated_places") as reader:
        fields = ["ADM0_A3", "SCALERANK", "FEATURECLA", "POP_MAX", "NAME_ZHT", "NAME_EN", "NAME"]
        for row in reader.iterShapeRecords(fields=fields):
            r = row.record
            x, y = row.shape.points[0]
            if r.ADM0_A3 == "TWN" or r.FEATURECLA in ("Historic place", "Scientific station", "Meteorological Station"):
                continue
            if r.SCALERANK > 7 and not EAST.contains(geo.Point(x, y)):
                continue
            en = r.NAME_EN or r.NAME
            zh = (r.NAME_ZHT or en).replace("安东市", "安東市").replace("济州", "濟州")
            if r.ADM0_A3 in ("CHN", "JPN", "KOR"):
                zh = zh.removesuffix("廣域市").removesuffix("市") if len(zh) > 2 else zh
            major = r.SCALERANK <= 3 or r.FEATURECLA == "Admin-0 capital" or r.POP_MAX >= 1_500_000
            rank = 0 if major else 1 if r.SCALERANK <= 6 or r.POP_MAX >= 200_000 else 2
            point = [rank, round(x * SCALE), round(y * SCALE), zh, en]
            cities.append((rank, r.SCALERANK, -r.POP_MAX, point))
    return [r[-1] for r in sorted(countries)] + [r[-1] for r in sorted(cities)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path, help="directory for verified public Natural Earth archives")
    parser.add_argument("--output", type=Path, default=ROOT / "src/timeline/data/world.json")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    lines = []
    land(args.cache, lines)
    details(args.cache, lines)
    places = labels(args.cache)
    lines = [line for line in lines if len(line) >= (9 if line[0] in (6, 9) else 5)]
    lines.sort(key=lambda line: (9, 6, 0, 10, 4, 3, 2, 1).index(line[0]))
    data = json.dumps({"scale": SCALE, "lines": lines, "places": places},
                      separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(data)
    print(f"{len(lines):,} shapes, {len(places):,} labels, {len(data):,} bytes")


if __name__ == "__main__":
    main()
