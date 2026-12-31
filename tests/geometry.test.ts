import { test } from 'node:test'
import assert from 'node:assert/strict'
import { junctions, schematic } from '../src/geometry.ts'
import { trip, places, type Point } from '../src/trip.ts'
import { levels, hasMap, currentDetail, defaults } from '../src/layers.ts'

test('all walks keep their endpoint and detour locations, retracing the same geometry in reverse', () => {
  let count = 0
  for (const a of places)
    for (const b of places)
      for (const c of [null, ...places]) {
        if (a === b || a === c || b === c) continue
        const t = trip({ from: a.id, to: b.id, via: c?.id ?? '' })
        const before = JSON.stringify(t)
        const project = ([x, y]: Point): Point => [(x - 121.52) * 121000, (25.055 - y) * 133000]
        const source = t.walk.p.map(project),
          direct = t.direct.p.map(project)
        const pin = c ? project([c.lon, c.lat]) : null
        const { route, base } = schematic(source, direct, pin)
        const reverse = schematic([...source].reverse(), [...direct].reverse(), pin)
        assert.deepEqual(route[0], source[0])
        assert.deepEqual(route.at(-1), source.at(-1))
        assert.deepEqual(reverse.route.reverse(), route)
        assert.deepEqual(reverse.base.reverse(), base)
        assert.ok(route.every((p) => p.every(Number.isFinite)))
        if (pin) assert.ok(route.some((p) => p[0] === pin[0] && p[1] === pin[1]))
        const stops = [source[0], source[source.length - 1], ...(pin ? [pin] : [])]
        const marks = junctions(source, t.walk.ticks, route, stops)
        assert.ok(marks.length <= 7)
        for (const [x, y] of marks) for (const [u, v] of stops) assert.ok(Math.hypot(x - u, y - v) >= 87)
        assert.equal(JSON.stringify(t), before)
        count++
      }
  assert.equal(count, 150)
})
test('map detail, place names, and text can vary independently', () => {
  assert.equal(currentDetail(defaults.geometry), '留白')
  assert.ok(!hasMap(levels.留白))
  assert.ok(hasMap({ ...levels.留白, streets: true }))
  assert.equal(currentDetail({ ...levels.完整, text: false }), '完整')
  assert.equal(currentDetail({ ...levels.路網, places: false }), undefined)
  assert.equal(currentDetail(defaults.rhythm), '街區')
  assert.equal(currentDetail(defaults.contour), '街區')
})
