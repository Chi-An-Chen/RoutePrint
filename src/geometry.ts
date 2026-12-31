import type { Point } from './trip.ts'

const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])
function nearest(p: Point, a: Point, b: Point): Point {
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
  )
  return [a[0] + dx * t, a[1] + dy * t]
}
function reduce(path: Point[], tolerance: number) {
  const out: Point[] = [path[0]]
  function span(i: number, j: number) {
    let d = tolerance,
      best = -1
    for (let k = i + 1; k < j; k++) {
      const gap = distance(path[k], nearest(path[k], path[i], path[j]))
      if (gap > d) {
        d = gap
        best = k
      }
    }
    if (best >= 0) {
      span(i, best)
      span(best, j)
    } else out.push(path[j])
  }
  span(0, path.length - 1)
  return out
}
// Only on bare paper. Straighten tiny wobbles without displacing the chosen
// places. Each long oblique segment splits into a diagonal and an axial run.
function diagramPart(path: Point[]) {
  // Square off near-axis elbows. Never move anchors or introduce an
  // extra axis simply to make a short stretch appear more interesting.
  const points = reduce(path, 15).map((p, i, all): Point => {
    if (i === 0 || i === all.length - 1) return p
    const a = all[i - 1],
      b = all[i + 1]
    const snap = (axis: 0 | 1) => {
      const near = Math.abs(a[axis] - p[axis]) < Math.abs(b[axis] - p[axis]) ? a : b
      return Math.abs(near[axis] - p[axis]) < 22 ? near[axis] : p[axis]
    }
    const next: Point = [snap(0), snap(1)]
    return distance(a, next) < 10 || distance(b, next) < 10 ? p : next
  })
  const out: Point[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    const x = b[0] - a[0],
      y = b[1] - a[1]
    const diagonal = Math.min(Math.abs(x), Math.abs(y))
    const axial = Math.abs(Math.abs(y) - Math.abs(x))
    if (diagonal > 5 && axial > 5 && (diagonal * axial) / (distance(a, b) || 1) < 49) {
      const dx = Math.sign(x) * diagonal,
        dy = Math.sign(y) * diagonal
      // Use the same bend for the reverse walk.
      out.push(a[0] < b[0] ? [a[0] + dx, a[1] + dy] : [b[0] - dx, b[1] - dy])
    }
    out.push(b)
  }
  return out
}
const key = (p: Point) => p.join(',')
export function schematic(walk: Point[], direct: Point[], via: Point | null) {
  const pinned = new Set<string>()
  if (via) pinned.add(key(via))
  // Keep shared branches and U-turns. Repeated stretches must simplify in
  // exactly the same way in both directions.
  const edges = new Map<string, Set<string>>()
  for (const path of [walk, direct]) {
    for (let i = 0; i < path.length; i++) {
      const id = key(path[i])
      const adjacent = edges.get(id) ?? new Set<string>()
      if (i > 0) adjacent.add(key(path[i - 1]))
      if (i < path.length - 1) adjacent.add(key(path[i + 1]))
      edges.set(id, adjacent)
    }
  }
  for (const [id, adjacent] of edges) if (adjacent.size !== 2) pinned.add(id)
  function simplify(path: Point[]) {
    let start = 0
    const line: Point[] = [path[0]]
    for (let i = 1; i < path.length; i++) {
      if (i + 1 < path.length && !pinned.has(key(path[i]))) continue
      const segment = path.slice(start, i + 1)
      const reverse = key(segment[0]) > key(segment[segment.length - 1])
      const bend = diagramPart(reverse ? segment.reverse() : segment)
      line.push(...(reverse ? bend.reverse() : bend).slice(1))
      start = i
    }
    return line
  }
  return { route: simplify(walk), base: simplify(direct) }
}

// Sample a handful of actual junctions, not uniformly spaced invented stops.
export function junctions(source: Point[], ticks: number[], path: Point[], stops: Point[]) {
  const marks: Point[] = []
  for (const index of ticks) {
    const raw = source[index]
    let point = raw,
      nearestGap = Infinity
    for (let j = 1; j < path.length; j++) {
      const p = nearest(raw, path[j - 1], path[j])
      const d = distance(raw, p)
      if (d < nearestGap) {
        nearestGap = d
        point = p
      }
    }
    if (
      nearestGap > 25 ||
      stops.some((p) => distance(p, point) < 87) ||
      marks.some((p) => distance(p, point) < 105)
    )
      continue
    if (path.slice(1, -1).some((p) => distance(p, point) < 29)) continue
    marks.push(point)
    if (marks.length === 7) break
  }
  return marks
}
