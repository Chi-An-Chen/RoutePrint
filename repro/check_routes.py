"""Verify route endpoints and lengths, detours, and the optional visual map overlay."""
import json
import sys
from itertools import permutations
from pathlib import Path

from routes import METRES_PER_SECOND, metres


def main(route_file, map_file=None):
    data = json.loads(Path(route_file).read_bytes())
    endpoints = {p['id']: [p['lon'], p['lat']] for p in data['places']}
    routes = data['routes']
    assert len(endpoints) == 6
    assert len(routes) == 30
    for a, b in permutations(endpoints, 2):
        r = routes[f"{a}-{b}"]
        p = r['p']
        assert p[0] == endpoints[a] and p[-1] == endpoints[b]
        assert len(p) == len(set(map(tuple, p))) >= 2
        assert r['ticks'] == sorted(set(r['ticks']))
        assert all(0 < i < len(p)-1 for i in r['ticks'])
        # Output coordinates are rounded, while the generator uses full precision.
        m = sum(metres(i, j) for i, j in zip(p, p[1:]))
        assert abs(r['m'] - m) < 2
        assert abs(r['s'] - m / METRES_PER_SECOND) < 2
    for a, c, b in permutations(endpoints, 3):
        assert routes[f"{a}-{c}"]['p'][-1] == routes[f"{c}-{b}"]['p'][0]
    print('30 directed routes and 120 detours verified.')
    if map_file:
        from shapely.geometry import Polygon, LineString
        from shapely.strtree import STRtree
        base = json.loads(Path(map_file).read_bytes())
        buildings = [Polygon(r).buffer(0) for r in base['buildings']]
        index = STRtree(buildings)
        street_lines = STRtree([LineString(w['p']) for w in base['roads']])
        for k, r in routes.items():
            line = LineString(r['p'])
            assert line.is_simple, k
            # Allow isolated point touches and rounding noise.
            for i in index.query(line, predicate='intersects'):
                assert line.intersection(buildings[i]).length <= 1e-6, (k, i)
            # Each segment should follow a street, alley or walkway in the map.
            for x, y in zip(r['p'], r['p'][1:]):
                segment = LineString([x, y])
                nearby = street_lines.query(segment, predicate='dwithin', distance=2e-6)
                assert any(street_lines.geometries[i].buffer(2e-6).covers(segment)
                           for i in nearby), (k, x, y)
        print(f'Checked against {len(buildings)} building outlines and {len(base["roads"])} ways.')


if __name__ == '__main__':
    main(*sys.argv[1:])
