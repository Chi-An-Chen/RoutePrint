import map from './data/map.json' with { type: 'json' }

type Point = [number, number]
const classes = new Set([
  'primary',
  'secondary',
  'tertiary',
  'residential',
  'unclassified',
  'living_street',
])
let cached: Point[][] | undefined

// Each way has two ends: 2*i at the start and 2*i+1 at the finish.
// The heading points into the way, so opposing headings continue straight.
export function streetTrails(): Point[][] {
  if (cached) return cached
  const roads = map.roads.filter((r) => classes.has(r.k))
  const junctions = new Map<string, { end: number; angle: number }[]>()
  roads.forEach(({ p }, i) => {
    for (const side of [0, 1]) {
      const a = p[side ? p.length - 1 : 0]
      const b = p[side ? p.length - 2 : 1]
      const angle = Math.atan2((b[1] - a[1]) * 110780, (b[0] - a[0]) * 100880)
      const key = a.join(',')
      const group = junctions.get(key) ?? []
      group.push({ end: 2 * i + side, angle })
      junctions.set(key, group)
    }
  })

  // Only join exact endpoints, never a nearby street or crossing. Match a
  // named continuation before considering an unlabelled way of the same class.
  const next = new Map<number, number>()
  for (const group of junctions.values()) {
    const pairs: { a: number; b: number; score: number }[] = []
    for (const a of group)
      for (const b of group) {
        if (a.end >= b.end) continue
        const r = roads[a.end >> 1],
          s = roads[b.end >> 1]
        if (r.n && s.n ? r.n !== s.n : r.k !== s.k) continue
        const alignment = -Math.cos(a.angle - b.angle)
        if (alignment < Math.cos(Math.PI / 6)) continue
        pairs.push({ a: a.end, b: b.end, score: alignment + (r.n && s.n ? 1 : 0) })
      }
    for (const { a, b } of pairs.sort((x, y) => y.score - x.score)) {
      if (next.has(a) || next.has(b)) continue
      next.set(a, b)
      next.set(b, a)
    }
  }

  const trails: Point[][] = []
  const used = new Set<number>()
  function follow(end: number | undefined) {
    const trail: Point[] = []
    while (end !== undefined && !used.has(end >> 1)) {
      const i = end >> 1
      used.add(i)
      const p = roads[i].p as Point[]
      for (let j = trail.length ? 1 : 0; j < p.length; j++) trail.push(p[end & 1 ? p.length - 1 - j : j])
      end = next.get(end ^ 1)
    }
    if (trail.length) trails.push(trail)
  }
  // Start with open chains, then consume any closed circuits.
  for (let end = 0; end < 2 * roads.length; end++) if (!next.has(end)) follow(end)
  for (let i = 0; i < roads.length; i++) if (!used.has(i)) follow(2 * i)
  cached = trails
  return trails
}
