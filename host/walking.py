"""Route over connected pedestrian edges. No network calls and no synthetic shortcuts."""

import heapq
import itertools
import math
from collections import defaultdict
from contextlib import closing
from dataclasses import dataclass

from .city import X, Y, connect, distance

LIMIT = 220


class RouteError(Exception):
    pass


@dataclass
class Anchor:
    point: tuple
    u: int
    v: int
    t: float
    gap: float


class WalkGraph:
    def __init__(self, path):
        self.xy = []
        self.edges = []
        self.cells = defaultdict(list)
        index = {}

        def intern(key, x, y):
            if key not in index:
                index[key] = len(self.xy)
                self.xy.append((x, y))
                self.edges.append([])
            return index[key]

        with closing(connect(path)) as db:
            for u, v, x1, y1, x2, y2, cost in db.execute(
                "SELECT u,v,x1,y1,x2,y2,cost FROM graph"
            ):
                a, b = intern(u, x1, y1), intern(v, x2, y2)
                if a != b and cost > 0:
                    self.edges[a].append((b, cost))
        # The spatial grid references edges crossing the cell, including long paths.
        for u, links in enumerate(self.edges):
            x, y = self.xy[u]
            for v, _ in links:
                if u > v and self.cost(v, u) is not None:
                    continue
                a, b = self.xy[v]
                for i in range(int(min(x, a) * 1000), int(max(x, a) * 1000) + 1):
                    for j in range(int(min(y, b) * 1000), int(max(y, b) * 1000) + 1):
                        self.cells[i, j].append((u, v))
        if not self.cells:
            raise ValueError("Empty walking graph")

    def cost(self, u, v):
        return next((m for n, m in self.edges[u] if n == v), None)

    def snap(self, point):
        x, y = point
        best = None
        i0, j0 = int(x * 1000), int(y * 1000)
        for r in range(4):
            for i in range(i0 - r, i0 + r + 1):
                for j in range(j0 - r, j0 + r + 1):
                    if max(abs(i - i0), abs(j - j0)) != r:
                        continue
                    for u, v in self.cells.get((i, j), ()):
                        a, b = self.xy[u]
                        c, d = self.xy[v]
                        dx, dy = (c - a) * X, (d - b) * Y
                        t = max(
                            0,
                            min(
                                1,
                                ((x - a) * X * dx + (y - b) * Y * dy)
                                / (dx * dx + dy * dy or 1),
                            ),
                        )
                        p = (a + (c - a) * t, b + (d - b) * t)
                        gap = distance(p, point)
                        if gap <= LIMIT and (not best or gap < best.gap):
                            best = Anchor(p, u, v, t, gap)
            if best and best.gap < r * 100:
                break
        if not best:
            raise RouteError("far")
        return best

    def ends(self, pt, arriving):
        for node, other, fraction in [(pt.u, pt.v, pt.t), (pt.v, pt.u, 1 - pt.t)]:
            cost = self.cost(node, other) if arriving else self.cost(other, node)
            if cost is not None or fraction == 0:
                yield node, (cost or 0) * fraction

    def leg(self, a, b):
        if distance(a.point, b.point) < 3:
            raise RouteError("same")
        if (a.u, a.v) == (b.u, b.v) and (a.t <= b.t or self.cost(a.v, a.u) is not None):
            nodes = []
        else:
            goals = dict(self.ends(b, True))
            best = dict(self.ends(a, False))
            prev = {}
            queue = [
                (0.99 * distance(self.xy[u], b.point) + cost, cost, u)
                for u, cost in best.items()
            ]
            heapq.heapify(queue)
            finish = None
            bound = math.inf
            while queue:
                estimate, cost, u = heapq.heappop(queue)
                if estimate >= bound:
                    break
                if cost != best[u]:
                    continue
                if u in goals and cost + goals[u] < bound:
                    finish, bound = u, cost + goals[u]
                for v, m in self.edges[u]:
                    new = cost + m
                    if new >= best.get(v, math.inf):
                        continue
                    best[v] = new
                    prev[v] = u
                    heapq.heappush(
                        queue, (new + 0.99 * distance(self.xy[v], b.point), new, v)
                    )
            if finish is None:
                raise RouteError("unreachable")
            nodes = [finish]
            while nodes[-1] in prev:
                nodes.append(prev[nodes[-1]])
            nodes.reverse()

        path = [a.point]
        ticks = []
        for u in nodes:
            p = self.xy[u]
            if distance(path[-1], p) > 0.01 and distance(p, b.point) > 0.01:
                if len(self.edges[u]) > 2:
                    ticks.append(len(path))
                path.append(p)
        path.append(b.point)
        meters = sum(distance(a, b) for a, b in itertools.pairwise(path))
        return {
            "p": path,
            "m": round(meters),
            "s": round(meters / 1.25),
            "ticks": ticks,
        }

    def route(self, points):
        anchors = [self.snap(p) for p in points]
        direct = self.leg(anchors[0], anchors[-1])
        legs = (
            []
            if len(anchors) == 2
            else [self.leg(a, b) for a, b in itertools.pairwise(anchors)]
        )
        return {
            "provider": "local",
            "direct": direct,
            "legs": legs,
            "gaps": [round(p.gap) for p in anchors],
        }
