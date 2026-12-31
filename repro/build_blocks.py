"""Polygonize public OSM road centrelines for Timeline's stylized city blocks."""

import argparse
import json
from heapq import heappop, heappush
from pathlib import Path

import osmium
import shapely as geo

SCALE = 100_000
M = 1 / 106_000
ROADS = ("motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified")


def read(pbf):
    osm = (
        osmium.FileProcessor(pbf)
        .with_locations("sparse_mem_array")
        .with_filter(osmium.filter.TagFilter(*[("highway", h) for h in ROADS]))
    )
    wkb = osmium.geom.WKBFactory()
    lines = []
    for obj in osm:
        if not obj.is_way():
            continue
        tags = obj.tags
        if (
            tags.get("area") == "yes"
            or tags.get("access") in ("no", "private")
            or tags.get("tunnel") == "yes"
        ):
            continue
        if tags.get("highway") in ("residential", "unclassified"):
            name = tags.get("name:zh") or tags.get("name") or ""
            if not tags.get("ref") and (not name or "巷" in name or "弄" in name or "街" in name):
                continue
        try:
            lines.append(geo.from_wkb(wkb.create_linestring(obj)))
        except (RuntimeError, geo.errors.GEOSException):
            continue
    return lines


def streets(lines):
    # Split road centrelines at visual crossings, including overpasses.
    network = geo.node(geo.multilinestrings(lines))
    return geo.get_parts(geo.polygonize(geo.get_parts(network)))


def footprints(polygons):
    # Exclude gaps between parallel carriageways, tiny islands and rural expanses.
    area = geo.area(polygons)
    chosen = polygons[
        (area >= 7000 * M * M)
        & (area < 900000 * M * M)
        & (2 * area / geo.length(polygons) > 26 * M)
        & (geo.get_num_interior_rings(polygons) == 0)
    ]
    # Simplify the full coverage at once so neighbours retain shared edges.
    blocks = geo.set_precision(geo.coverage_simplify(chosen, 26 * M), 1 / SCALE)
    # Rounding to the atlas grid can make a few near-touching edges cross.
    blocks = blocks[geo.is_empty(geo.coverage_invalid_edges(blocks))]
    for block in sorted(blocks, key=lambda p: -p.area):
        if block.geom_type == "Polygon" and not block.is_empty and not block.interiors:
            yield [(round(x * SCALE), round(y * SCALE)) for x, y in block.exterior.coords[:-1]]


def colour(rings):
    # Shared road segments are neighbours. Corner contacts are not.
    edges = {}
    adjacent = [set() for _ in rings]
    for i, ring in enumerate(rings):
        for a, b in zip(ring, ring[1:] + ring[:1]):
            key = (min(a, b), max(a, b))
            j = edges.get(key)
            if j is None:
                edges[key] = i
            else:
                adjacent[i].add(j)
                adjacent[j].add(i)
    # Fill the most colour-constrained blocks first. Rotate the preferred hue
    # deterministically so isolated blocks do not all receive the same tint.
    shades = [0] * len(rings)
    taken = [set() for _ in rings]
    queue = []
    for i, neighbours in enumerate(adjacent):
        heappush(queue, (0, -len(neighbours), i))
    while queue:
        _, _, i = heappop(queue)
        if shades[i]:
            continue
        options = [11 + (i + j) % 4 for j in range(4)]
        shades[i] = next((c for c in options if c not in taken[i]), options[0])
        for j in adjacent[i]:
            if not shades[j] and shades[i] not in taken[j]:
                taken[j].add(shades[i])
                heappush(queue, (-len(taken[j]), -len(adjacent[j]), j))
    return shades


def build(polygons):
    rings = list(footprints(polygons))
    lines = [[c, *[i for xy in ring for i in xy]] for c, ring in zip(colour(rings), rings)]
    return {"scale": SCALE, "lines": lines, "places": []}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    atlas = build(streets(read(args.pbf)))
    payload = json.dumps(atlas, separators=(",", ":")).encode()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(payload)
    print(f"{len(atlas['lines']):,} city blocks, {len(payload):,} bytes.")


if __name__ == "__main__":
    main()
