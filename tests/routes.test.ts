import test from 'node:test'
import assert from 'node:assert/strict'
import {
  durationDelta,
  initial,
  mins,
  navigation,
  places,
  trip,
  type Place,
  type Trip,
} from '../src/trip.ts'

const xy = (p: Place) => [p.lon, p.lat]
const ids = places.map((p) => p.id)
function checkLink(t: Trip) {
  const u = new URL(navigation(t))
  assert.equal(u.origin + u.pathname, 'https://www.google.com/maps/dir/')
  assert.deepEqual(Object.fromEntries(u.searchParams), {
    api: '1',
    travelmode: 'walking',
    origin: xy(t.from).reverse().join(),
    destination: xy(t.to).reverse().join(),
    ...(t.via && { waypoints: xy(t.via).reverse().join() }),
  })
}

test('30 directed walks and 120 single-stop detours', () => {
  let pairs = 0,
    detours = 0
  for (const from of ids)
    for (const to of ids) {
      if (from === to) continue
      const t = trip({ from, to, via: '' })
      const { p, m, s } = t.walk
      assert.deepEqual(p[0], xy(t.from))
      assert.deepEqual(p.at(-1), xy(t.to))
      assert.ok(m > 0 && Math.abs(m / 1.25 - s) < 2)
      assert.deepEqual(t.loops, [])
      checkLink(t)
      pairs++
      for (const via of ids) {
        if (from === via || to === via) continue
        const d = trip({ from, to, via })
        const a = trip({ from, to: via, via: '' }).walk
        const b = trip({ from: via, to, via: '' }).walk
        assert.deepEqual(d.direct, t.walk)
        assert.deepEqual(a.p.at(-1), b.p[0])
        assert.deepEqual(d.walk.p, a.p.concat(b.p.slice(1)))
        assert.deepEqual([d.walk.m, d.walk.s], [a.m + b.m, a.s + b.s])
        assert.deepEqual(
          d.walk.ticks.map((i) => d.walk.p[i]),
          [...a.ticks.map((i) => a.p[i]), ...b.ticks.map((i) => b.p[i])],
        )
        assert.equal(d.loops.length, 1)
        const ring = d.loops[0]
        const area2 = ring.reduce((sum, [x, y], i) => {
          const [u, v] = ring[(i + 1) % ring.length]
          return sum + x * v - y * u
        }, 0)
        assert.ok(ring.length >= 3 && Math.abs(area2) > 1e-12)
        checkLink(d)
        detours++
      }
    }
  assert.deepEqual([pairs, detours], [30, 120])
})

test('Zhongshan via Chifeng, duration boundaries and invalid selections', () => {
  assert.deepEqual(initial, { from: 'zhongshan', to: 'shuanglian', via: 'chifeng' })
  const { walk, direct } = trip(initial)
  assert.deepEqual([direct.m, walk.m, mins(walk.s)], [591, 702, 9])
  assert.equal(mins(0), 1)
  assert.equal(durationDelta(29), '約同時抵達')
  assert.match(durationDelta(30), /不到 1/)
  assert.match(durationDelta(-60), /省下.*1/)
  assert.throws(() => trip({ ...initial, from: initial.to }), /不同的地點/)
  assert.throws(() => trip({ ...initial, to: 'unknown' }), /不同的地點/)
  for (const via of [initial.from, initial.to, 'unknown']) {
    assert.throws(() => trip({ ...initial, via }), /沒有連續/)
  }
})
