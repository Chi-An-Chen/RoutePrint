import { test } from 'node:test'
import assert from 'node:assert/strict'
import map from '../src/data/map.json' with { type: 'json' }
import { streetTrails } from '../src/streetTrails.ts'

test('the animated network uses every selected street edge once, without shortcuts', () => {
  const source = map.roads.filter((r) =>
    /^(primary|secondary|tertiary|residential|unclassified|living_street)$/.test(r.k),
  )
  const edges = (points: number[][]) =>
    points.slice(1).map((p, i) => [String(points[i]), String(p)].sort().join(';'))
  const expected = source.flatMap((r) => edges(r.p))
  const trails = streetTrails()
  assert.equal(streetTrails(), trails)
  assert.ok(trails.length > 0 && trails.length < source.length)
  assert.ok(trails.every((t) => t.length >= 2))
  const actual = trails.flatMap(edges)
  assert.equal(new Set(actual).size, actual.length)
  assert.deepEqual(actual.sort(), expected.sort())
})
