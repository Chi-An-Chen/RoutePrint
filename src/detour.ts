type Point = [number, number]
const key = ([x, y]: Point) => x + ',' + y
const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1]

// Remove consecutive duplicates and exact out-and-back spurs from this
// comparison only. Keep the full route for the line, distance and time.
function simplify(path: Point[]): Point[] {
  const stack: Point[] = []
  for (const p of path) {
    const n = stack.length
    if (n && same(p, stack[n - 1])) continue
    if (n > 1 && same(p, stack[n - 2])) stack.pop()
    else stack.push(p)
  }
  return stack
}

function side(a: Point, b: Point, p: Point): number {
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
  return Math.abs(cross) < 1e-16 ? 0 : Math.sign(cross)
}

// Shared OSM nodes and identical edges are valid. A partial overlap,
// an unsplit crossing or a T-junction is ambiguous, so omit the fill.
function conflict(a: Point, b: Point, c: Point, d: Point): boolean {
  for (const i of [0, 1] as const) {
    if (Math.max(a[i], b[i]) < Math.min(c[i], d[i]) || Math.max(c[i], d[i]) < Math.min(a[i], b[i]))
      return false
  }
  if (same(b, c) || same(b, d)) [a, b] = [b, a]
  if (same(a, d)) [c, d] = [d, c]
  if (same(a, c)) {
    return (
      !same(b, d) &&
      side(a, b, d) === 0 &&
      (b[0] - a[0]) * (d[0] - a[0]) + (b[1] - a[1]) * (d[1] - a[1]) > 0
    )
  }
  return side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0
}

/** Each ring follows the original route out and the detour back.
 *  The first vertex is not duplicated. Close rings when drawing. */
export function detourLoops(direct: Point[], via: Point[]): Point[][] {
  const a = simplify(direct)
  const b = simplify(via)
  if (a.length < 2 || b.length < 2 || !same(a[0], b[0]) || !same(a[a.length - 1], b[b.length - 1]))
    return []

  const index = new Map(b.map((p, i) => [key(p), i]))
  if (index.size !== b.length || new Set(a.map(key)).size !== a.length) return []

  const rings: Point[][] = []
  let left = 0,
    right = 0
  for (let i = 1; i < a.length; i++) {
    const j = index.get(key(a[i]))
    if (j === undefined) continue
    if (j <= right) return []
    if (i > left + 1 || j > right + 1) {
      rings.push([...a.slice(left, i), ...b.slice(right + 1, j + 1).reverse()])
    }
    left = i
    right = j
  }
  if (!rings.length) return []

  // Small, local walking routes. Test both paths together to catch
  // intersections between separate candidate rings, too.
  const edges = [a, b].flatMap((path) => path.slice(1).map((end, i) => [path[i], end]))
  for (let i = 0; i < edges.length; i++) {
    const [p, q] = edges[i]
    for (let j = 0; j < i; j++) {
      const [u, v] = edges[j]
      if (conflict(p, q, u, v)) return []
    }
  }
  return rings
}
