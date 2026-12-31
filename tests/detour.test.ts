import { detourLoops } from '../src/detour.ts'

type P = [number, number]
const a: P = [0, 0],
  b: P = [1, 0],
  c: P = [2, 0],
  d: P = [3, 0]
const e: P = [4, 0],
  f: P = [5, 0],
  x: P = [1, 1],
  y: P = [2, 1]
const z: P = [3, -1],
  w: P = [4, -1]
const line: P[] = [a, b, c, d, e, f]

function check(name: string, direct: P[], via: P[], expected: P[][]) {
  const before = JSON.stringify([direct, via])
  const result = detourLoops(direct, via)
  if (JSON.stringify(result) !== JSON.stringify(expected)) {
    throw new Error(name + ': ' + JSON.stringify(result))
  }
  if (JSON.stringify([direct, via]) !== before) throw new Error(name + ' mutated input')
}

check('shared head and tail', line, [a, b, x, y, c, d, e, f], [[b, c, y, x]])
check(
  'separate faces',
  line,
  [a, b, x, y, c, d, z, w, e, f],
  [
    [b, c, y, x],
    [d, e, w, z],
  ],
)
check(
  'touching at a vertex',
  [b, c, d],
  [b, x, c, z, d],
  [
    [b, c, x],
    [c, d, z],
  ],
)
check('reverse', [c, b], [c, y, x, b], [[c, b, x, y]])
check('same route', line, line, [])
check('single location', [b], [b, x, b], [])
check('missing endpoint', line, [a, b, c], [])
check('return spur and duplicates', line, [a, b, b, x, y, y, x, b, c, d, e, f], [])
check('mixed spur and loop', [b, c], [b, x, y, x, c], [[b, c, x]])
check('inverted common node order', [a, b, c, d], [a, x, c, b, y, d], [])
check('self-crossing', [a, d], [a, y, x, d], [])
check('crossing without node', [a, e], [a, x, z, e], [])
check('nested loop', [a, d], [a, b, x, y, b, d], [])
check('collinear split', [a, d], [a, b, c, d], [])
check('unsplit contact', [a, d], [a, x, c, y, d], [])
check(
  'small real-world scale',
  [
    [121.51, 25.05],
    [121.51, 25.0501],
  ],
  [
    [121.51, 25.05],
    [121.5101, 25.05],
    [121.51, 25.0501],
  ],
  [
    [
      [121.51, 25.05],
      [121.51, 25.0501],
      [121.5101, 25.05],
    ],
  ],
)
console.log('detourLoops: all 16 cases passed')
