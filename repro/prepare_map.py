"""Produce the Routeprint Taipei extract from Overpass JSON using Python 3."""

import argparse
import collections
import json
import math
import subprocess
from pathlib import Path


BOUNDS = (121.506, 25.044, 121.534, 25.066)
SNAPSHOT = "2026-12-31T02:14:16Z"
HIGHWAYS = {
    "trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link",
    "tertiary", "tertiary_link", "residential", "living_street", "unclassified",
    "service", "pedestrian", "cycleway", "footway", "path", "steps", "busway",
}


def fetch(filename, history):
    if filename.exists():
        raise SystemExit(f"{filename} already exists. Use a new input path or omit --fetch.")
    west, south, east, north = BOUNDS
    box = f"({south},{west},{north},{east})"
    at_time = f'[date:"{SNAPSHOT}"]' if history else ""
    query = (
        f"[out:json][timeout:40]{at_time};(way{box};"
        f'node[~"^(name|railway|public_transport|amenity|shop|entrance)$"~"."]{box};'
        ");(._;>;);out body;"
    )
    subprocess.run([
        "curl", "--fail", "--location", "--silent", "--show-error", "--max-time", "80",
        "--user-agent", "Routeprint/0.1 (public Taipei neighbourhood map)",
        "--get", "https://overpass-api.de/api/interpreter",
        "--data-urlencode", "data=" + query, "--output", str(filename)
    ], check=True)


def at_grade(tags):
    return (
        tags.get("indoor", "no") == "no"
        and tags.get("tunnel", "no") in {"no", "building_passage"}
        and tags.get("location") != "underground"
        and not tags.get("layer", "").startswith("-")
        and not tags.get("level", "").startswith("-")
    )


def in_window(point):
    x, y = point
    west, south, east, north = BOUNDS
    return west <= x <= east and south <= y <= north


def interpolate(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in (0, 1))


def clip_line(points):
    # Clip each segment separately so roads crossing the frame twice remain split.
    chain = []
    for a, b in zip(points, points[1:]):
        lo, hi = 0, 1
        for i in (0, 1):
            d = b[i] - a[i]
            if not d:
                if not BOUNDS[i] <= a[i] <= BOUNDS[i + 2]:
                    hi = -1
                continue
            t = (BOUNDS[i] - a[i]) / d
            u = (BOUNDS[i + 2] - a[i]) / d
            lo, hi = max(lo, min(t, u)), min(hi, max(t, u))
        if hi <= lo:
            if chain:
                yield chain
                chain = []
            continue
        if not chain:
            chain.append(interpolate(a, b, lo))
        chain.append(interpolate(a, b, hi))
        if hi < 1:
            yield chain
            chain = []
    if chain:
        yield chain


def clip_ring(points):
    # Sutherland–Hodgman clipping against the four sides of the neighbourhood.
    if all(map(in_window, points)):
        return points
    ring = points[:-1]
    for boundary, edge in enumerate(BOUNDS):
        axis, sign = boundary % 2, 1 if boundary < 2 else -1
        if not ring:
            return []
        new_ring = []
        previous = ring[-1]
        for current in ring:
            prev_in = (previous[axis] - edge) * sign >= 0
            curr_in = (current[axis] - edge) * sign >= 0
            if curr_in != prev_in:
                t = (edge - previous[axis]) / (current[axis] - previous[axis])
                new_ring.append(interpolate(previous, current, t))
            if curr_in:
                new_ring.append(current)
            previous = current
        ring = new_ring
    return ring + ring[:1]


def area(ring):
    # Approximate local square metres, used only to omit sub-pixel detail.
    x0, y0 = BOUNDS[:2]
    return abs(sum(
        (x - x0) * (v - y0) - (u - x0) * (y - y0)
        for (x, y), (u, v) in zip(ring, ring[1:])
    )) * 0.5 * 111319.5 ** 2 * math.cos(math.radians(y0))


def rounded(points):
    out = []
    for x, y in points:
        p = (round(x, 6), round(y, 6))
        if not out or out[-1] != p:
            out.append(p)
    return out


def layer(tags):
    if tags.get("building", "no") not in {"no", "roof", "construction"}:
        return "buildings"
    if tags.get("natural") == "water":
        return "water"
    if (tags.get("landuse") in {"grass", "meadow", "forest", "village_green"}
            or tags.get("leisure") in {"park", "garden", "nature_reserve", "common"}
            or tags.get("natural") in {"scrub", "wood", "shrubbery"}):
        return "parks"


def convert(raw):
    if raw.get("remark"):
        raise ValueError(raw["remark"])
    out = {"roads": [], "buildings": [], "parks": [], "water": []}
    nodes = {
        obj["id"]: (obj["lon"], obj["lat"])
        for obj in raw["elements"] if obj["type"] == "node"
    }
    for way in raw["elements"]:
        if way["type"] != "way":
            continue
        tags = way.get("tags", {})
        if not at_grade(tags):
            continue
        pts = [nodes[n] for n in way["nodes"]]
        road = tags.get("highway")
        if (road in HIGHWAYS and tags.get("area") != "yes"
                and tags.get("access") not in {"private", "no"}
                and tags.get("service") != "parking_aisle"):
            name = tags.get("name:zh-Hant") or tags.get("name:zh") or tags.get("name", "")
            for path in clip_line(pts):
                path = rounded(path)
                if len(path) >= 2:
                    out["roads"].append({"p": path, "k": road, "n": name})
        polygon = layer(tags)
        if polygon and len(pts) >= 4 and pts[0] == pts[-1]:
            ring = rounded(clip_ring(pts))
            if len(ring) >= 4 and area(ring) >= 4:
                # Keep winding consistent for same-layer compound fills in Canvas/SVG.
                if sum((b[0]-a[0])*(b[1]+a[1]) for a,b in zip(ring,ring[1:])) < 0:
                    ring.reverse()
                out[polygon].append(ring)
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Overpass JSON")
    parser.add_argument("output", type=Path, help="Drawing data JSON")
    parser.add_argument("--fetch", choices=["latest", "snapshot"], help="Download the input first")
    args = parser.parse_args()
    if args.input.resolve() == args.output.resolve():
        parser.error("Input and output must be distinct")
    if args.fetch:
        fetch(args.input, args.fetch == "snapshot")
    raw = json.loads(args.input.read_text(encoding="utf-8"))
    result = convert(raw)
    print("OSM database timestamp", raw["osm3s"]["timestamp_osm_base"])
    print({k: len(v) for k, v in result.items()})
    print("Street classes", collections.Counter(r["k"] for r in result["roads"]))
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
