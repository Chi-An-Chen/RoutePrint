import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cameraAt, fly, follow } from '../src/timeline/camera.ts'
import { distance, locate, type Frame, type Shot } from '../src/timeline/journey.ts'
import type { Month } from '../src/timeline/model.ts'

const month: Month = {
  year: 2024,
  month: 1,
  days: 31,
  count: 1,
  events: 0,
  samples: 3,
  hours: Array(31 * 24).fill(0),
  dots: [],
  zoom: 1,
  focus: [0, 0],
}
const origin = { lon: 121, lat: 25, width: 3.25 }
const destination = { lon: 122.4, lat: 26, width: 3.25 }
function ride(frame: Frame, start = 0, lead = 0, duration = 6): Shot {
  return {
    month,
    frame,
    start,
    lead,
    end: start + lead + duration,
    detail: true,
    overview: false,
    points: [-0.01, 0, 0.01].map((delta, i) => ({
      lon: frame.lon + delta,
      lat: frame.lat + delta,
      at: i / 1000,
      stay: 0,
      link: i > 0,
    })),
    stops: [0, 0.5, 1],
  }
}
function near(a: Frame, b: Frame, tolerance = 1e-6) {
  assert.ok(distance(a, b) < tolerance, `centers differ by ${distance(a, b)} km`)
  assert.ok(Math.abs(a.width - b.width) < tolerance, `widths differ: ${a.width}, ${b.width}`)
}

test('a regional flight eases away from both anchors and widens before approaching the next place', () => {
  const frames = Array.from({ length: 101 }, (_, i) => fly(origin, destination, i / 100))
  assert.deepEqual(fly(origin, destination, -1), origin)
  assert.deepEqual(fly(origin, destination, 2), destination)
  assert.deepEqual(frames[0], origin)
  assert.deepEqual(frames[100], destination)
  const peak = frames[50]
  assert.ok(peak.width > distance(origin, destination))
  assert.ok(peak.width > fly(origin, { ...origin, lon: 121.05 }, 0.5).width)
  assert.ok(Math.abs(peak.lon - 121.7) < 1e-6 && Math.abs(peak.lat - 25.5) < 1e-6)
  for (let i = 1; i <= 100; i++) {
    const a = frames[i - 1],
      b = frames[i]
    assert.ok(b.lon >= a.lon && b.lat >= a.lat)
    assert.ok(i <= 50 ? b.width > a.width : b.width < a.width)
  }
  for (const [a, b] of [
    [origin, destination],
    [destination, origin],
  ]) {
    const early = fly(a, b, 0.01),
      later = fly(a, b, 0.02)
    assert.ok(distance(a, early) < distance(early, later))
    assert.ok(early.width - a.width < later.width - early.width)
  }
})

test('a stationary zoom preserves its center and flights between unequal scales are reversible', () => {
  const wide = { ...origin, width: 130 }
  near(fly(origin, origin, 0.5), origin)
  const middle = fly(origin, wide, 0.5)
  assert.ok(distance(middle, origin) < 1e-8)
  assert.ok(middle.width > origin.width && middle.width < wide.width)
  for (const t of [0.01, 0.25, 0.5, 0.8, 0.99])
    near(fly(wide, destination, t), fly(destination, wide, 1 - t))
})

test('flights across the antimeridian stay local in either direction', () => {
  const west = { ...origin, lon: 179.9 },
    east = { ...origin, lon: -179.9 }
  for (const [a, b] of [
    [west, east],
    [east, west],
  ]) {
    for (let i = 0; i <= 100; i++) {
      const p = fly(a, b, i / 100)
      assert.ok(Math.abs(p.lon) >= 179.9 - 1e-8 && Math.abs(p.lon) <= 180)
      assert.ok(p.width > 0 && p.width < 100)
    }
    assert.ok(Math.abs(fly(a, b, 0.5).lon) > 179.9999)
  }
})

test('a detail shot tracks the marker, leaves room ahead, and seeks without playback history', () => {
  const shot = ride(origin)
  const start = follow(shot, shot.start),
    finish = follow(shot, shot.end)
  assert.ok(start.lon < origin.lon && start.lat < origin.lat)
  assert.ok(finish.lon > origin.lon && finish.lat > origin.lat)
  const middle = follow(shot, 3)
  assert.ok(middle.lon > locate(shot, 3)!.head.lon)
  for (let i = 0; i <= 120; i++) {
    const time = (shot.end * i) / 120
    const camera = follow(shot, time)
    assert.ok(camera.width > 0 && camera.width < origin.width)
    assert.ok(distance(camera, locate(shot, time)!.head) < camera.width / 2)
  }
  assert.deepEqual(follow(shot, 3), middle)
  assert.deepEqual(follow(shot, -1), start)
  assert.deepEqual(follow(shot, shot.end + 1), finish)
})

test('empty shots and overviews hold still, and a disconnected group never chases its points', () => {
  const shot = ride(origin)
  const group = { ...shot, detail: false, points: shot.points.map((p) => ({ ...p, link: false })) }
  for (const t of [0, 1.5, 3, 4.5, 6]) {
    assert.deepEqual(follow({ ...shot, overview: true }, t), origin)
    assert.deepEqual(follow({ ...shot, points: [], stops: [] }, t), origin)
    const steady = follow(group, t)
    assert.equal(steady.lon, origin.lon)
    assert.equal(steady.lat, origin.lat)
    assert.ok(steady.width > 0.9 * origin.width && steady.width <= origin.width)
  }
})

test('camera travel joins the previous last frame to the next first frame before the track plays', () => {
  const first = ride(origin, 0, 0, 15)
  const second = ride(destination, first.end, 2.9)
  const overview = {
    ...ride({ ...origin, width: 350 }, second.end, 2),
    overview: true,
    detail: false,
    stops: [],
  }
  const shots = [first, second, overview]
  assert.deepEqual(cameraAt(shots, 0, 0), { phase: 1, frame: follow(first, 0) })
  for (const i of [1, 2]) {
    const prev = shots[i - 1],
      next = shots[i]
    const start = next.start,
      middle = start + next.lead! / 2,
      arrival = start + next.lead!
    const departureFrame = follow(prev, prev.end),
      arrivalFrame = follow(next, arrival)
    assert.deepEqual(cameraAt(shots, i, start), { phase: 0, frame: departureFrame })
    const crossing = cameraAt(shots, i, middle)
    assert.ok(Math.abs(crossing.phase - 0.5) < 1e-8)
    near(crossing.frame, fly(departureFrame, arrivalFrame, 0.5))
    near(cameraAt(shots, i, start + 1e-6).frame, departureFrame)
    near(cameraAt(shots, i, arrival - 1e-6).frame, arrivalFrame)
    assert.deepEqual(cameraAt(shots, i, arrival), { phase: 1, frame: arrivalFrame })
    if (!next.overview) assert.deepEqual(locate(next, middle)!.head, next.points[0])
  }
  assert.deepEqual(cameraAt(shots, 2, overview.end), { phase: 1, frame: overview.frame })
})
