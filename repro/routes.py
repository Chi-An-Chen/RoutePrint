"""Generate Routeprint's small, deterministic, OSM-derived walking graph extract.
Python 3.10+ standard library. Usage: python3 routes.py taipei.json routes.json
"""
import heapq
import json
import math
import sys
from collections import defaultdict
from itertools import combinations
from pathlib import Path

# (stable key, display name, short English name, meeting point, graph node)
PLACES = (
    ("zhongshan", "中山站", "Zhongshan", "4 號出口", 3111004284),
    ("shuanglian", "雙連站", "Shuanglian", "1 號出口", 3221770918),
    ("chifeng", "赤峰街", "Chifeng St.", "41 巷口", 662161284),
    ("spot", "光點台北", "SPOT Taipei", "中山北路二段側", -1),
    ("moca", "台北當代藝術館", "MoCA Taipei", "長安西路側", -2),
    ("ningxia", "寧夏夜市", "Ningxia Night Market", "南京西路端", 3992167444),
)

# Weight only affects path selection. Displayed length is unweighted.
WEIGHT = {"footway": 1, "path": 1, "pedestrian": 1, "living_street": 1.04,
          "residential": 1.10, "service": 1.15, "steps": 1.30}
DENY = {"private", "no", "customers", "permit", "delivery", "employees"}
METRES_PER_SECOND = 4.5 / 3.6
# Omit edges where the source street centreline clips the edge of a mapped
# building in this specific OSM snapshot. These are not closure reports.
AVOID = {
    frozenset(edge) for edge in (
        (7702583070, 9260222093), (9260222093, 8728046950),  # way 51885053
        (662161247, 662161248),                            # way 362009243
        (2137955893, 6873696165), (6873696165, 6873696163), # way 733943186
    )
}


def metres(p, q):
    x, y = map(math.radians, p)
    u, v = map(math.radians, q)
    h = math.sin((y-v)/2)**2 + math.cos(y) * math.cos(v) * math.sin((x-u)/2)**2
    return 12742017.6 * math.asin(math.sqrt(h))


def split_frontage(ways, points, way, a, b, fraction, new_id):
    """Choose a sidewalk point, not the building centroid, for the two venues."""
    ids = ways[way]["nodes"]
    pos = ids.index(a)
    if ids[pos + 1] != b:
        raise ValueError(f"Sidewalk {way} has changed. Review the meeting point.")
    points[new_id] = tuple(i + (j-i)*fraction for i, j in zip(points[a], points[b]))
    ids.insert(pos+1, new_id)


def allowed(tags):
    if tags.get("access") in DENY or tags.get("foot") in DENY:
        return False
    if tags.get("level", "0") != "0" or tags.get("layer", "0").startswith("-"):
        return False
    if tags.get("tunnel", "no") != "no" or tags.get("location") == "underground":
        return False
    if tags.get("indoor") == "yes" or tags.get("barrier") in {"wall", "fence", "block"}:
        return False
    return True


def make_graph(nodes, ways, points):
    graph = defaultdict(dict)
    for way in ways.values():
        tags = way.get("tags", {})
        kind = tags.get("highway")
        if kind not in WEIGHT or tags.get("area") == "yes" or not allowed(tags):
            continue
        if kind == "service" and tags.get("service") != "alley":
            continue
        if tags.get("conveying", "no") != "no":
            continue
        direction = tags.get("oneway:foot", "no")
        for a, b in zip(way["nodes"], way["nodes"][1:]):
            if a not in points or b not in points or frozenset((a, b)) in AVOID:
                continue
            if not all(allowed(nodes.get(n, {}).get("tags", {})) for n in (a, b)):
                continue
            cost = WEIGHT[kind] * metres(points[a], points[b])
            if direction != "-1":
                graph[a][b] = min(graph[a].get(b, math.inf), cost)
            if direction not in {"yes", "true", "1"}:
                graph[b][a] = min(graph[b].get(a, math.inf), cost)
    return graph


def walk(graph, start, end):
    queue = [(0, start)]
    scores = {start: 0}
    parent = {start: None}
    while queue:
        score, node = heapq.heappop(queue)
        if score != scores[node]:
            continue
        if node == end:
            path = []
            while node is not None:
                path.append(node)
                node = parent[node]
            return path[::-1]
        for nxt, cost in graph[node].items():
            new = score + cost
            if new < scores.get(nxt, math.inf):
                scores[nxt] = new
                parent[nxt] = node
                heapq.heappush(queue, (new, nxt))
    raise ValueError(f"No walkable connection for {start} to {end}")


def package(path, graph, points, nodes):
    length = sum(metres(points[a], points[b]) for a, b in zip(path, path[1:]))
    ticks = [
        i for i, n in enumerate(path[1:-1], 1)
        if len(graph[n]) >= 3 or nodes.get(n, {}).get("tags", {}).get("highway") == "crossing"
    ]
    return {
        "p": [[round(x, 6), round(y, 6)] for x, y in (points[n] for n in path)],
        "m": round(length),
        "s": round(length / METRES_PER_SECOND),
        "ticks": ticks,
    }


def generate(doc):
    nodes = {e["id"]: e for e in doc["elements"] if e["type"] == "node"}
    ways = {e["id"]: e for e in doc["elements"] if e["type"] == "way"}
    points = {i: (row["lon"], row["lat"]) for i, row in nodes.items()}
    # Cinema: east-facing sidewalk outside OSM node 9375696094. Museum: north
    # sidewalk of Chang'an W. Rd., opposite the central facade of way 217690234.
    split_frontage(ways, points, 461272339, 4568589283, 4568593146, .33, -1)
    split_frontage(ways, points, 1012478863, 7702086578, 8399091813, .55, -2)
    graph = make_graph(nodes, ways, points)
    places = [{"id": key, "name": name, "en": en, "detail": detail,
               "lon": round(points[n][0], 6), "lat": round(points[n][1], 6)}
              for key, name, en, detail, n in PLACES]
    routes = {}
    for a, b in combinations(PLACES, 2):
        for src, dst in ((a, b), (b, a)):
            path = walk(graph, src[-1], dst[-1])
            routes[f"{src[0]}-{dst[0]}"] = package(path, graph, points, nodes)
    return {"places": places, "routes": routes}


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    result = generate(json.loads(Path(sys.argv[1]).read_bytes()))
    Path(sys.argv[2]).write_text(json.dumps(result, ensure_ascii=False,
                                           separators=(",", ":")) + "\n", encoding="utf-8")
