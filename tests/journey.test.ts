import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTimeline } from '../src/timeline/model.ts'
import { locate, makeJourney, sceneAt, selectDay, track, type Shot } from '../src/timeline/journey.ts'

// Synthetic observations starting two minutes before local midnight.
const startTime = '2024-02-28T23:58:00+08:00'
const stamp = (minute: number) => new Date(Date.parse(startTime) + minute * 60000).toISOString()
const move = (from: number, to: number) => ({
  startTime: stamp(from),
  endTime: stamp(to),
  startTimeTimezoneUtcOffsetMinutes: 480,
  activity: { type: 'IN_TRAIN' },
})
const path = (...samples: [minute: number, lon: number, lat?: number][]) => ({
  startTime,
  timelinePath: samples.map(([minute, lon, lat = 25]) => ({
    time: stamp(minute),
    point: `geo:${lat},${lon}`,
  })),
})
const album = (...rows: unknown[]) => readTimeline({ semanticSegments: rows }, true)
const links = (...rows: unknown[]) => track(album(...rows).months[0]).map((p) => p.link)
const playback = (shot: Shot) =>
  Array.from({ length: 101 }, (_, i) => locate(shot, shot.start + ((shot.end - shot.start) * i) / 100)!)

test('map coordinates are opt-in, rounded and paired with dots in chronological order', () => {
  const rows = [path([1, 121.567819, 25.123419], [0, 121.562381, 25.111176]), move(0, 2)]
  const [print] = readTimeline(rows).months
  assert.equal('geography' in print, false)
  assert.equal('mapLinks' in print, false)
  assert.deepEqual(track(print), [])
  assert.deepEqual(track(selectDay(print, 28).months[0]), [])
  const [map] = album(...rows).months
  const { geography, mapLinks, ...art } = map
  assert.deepEqual(art, print)
  assert.deepEqual(geography, [
    [121.5624, 25.1112],
    [121.5678, 25.1234],
  ])
  assert.deepEqual(mapLinks, [false, true])
  assert.deepEqual(
    track(map).map((p) => p.at),
    print.dots.map((d) => d.at),
  )
  assert.ok(!JSON.stringify(map).includes('121.567819'))
})

test('a connected run moves continuously, holding its actual endpoints', () => {
  const [ride] = makeJourney(album(move(0, 2), path([1, 121.01, 25.01], [0, 121]))).shots
  assert.ok(ride.detail)
  const frames = playback(ride)
  assert.deepEqual(frames[0].head, ride.points[0])
  assert.deepEqual(frames.at(-1)!.head, ride.points[1])
  const moving = frames.filter((f) => f.moving && f.phase > 0)
  assert.ok(moving.length > 30)
  for (const { head, phase, day } of moving) {
    assert.ok(Math.abs(head.lon - (121 + phase * 0.01)) < 1e-9)
    assert.ok(Math.abs(head.lat - (25 + phase * 0.01)) < 1e-9)
    assert.equal(day, 28)
  }
  assert.ok(frames.every(({ head }, i) => i === 0 || head.at >= frames[i - 1].head.at))
})

test('a gap holds one endpoint then cuts to the other without crossing the intervening map', () => {
  const [gap] = makeJourney(album(move(0, 8), path([0, 121], [6, 121.008]))).shots
  const frames = playback(gap)
  assert.ok(frames.every((f) => !f.moving))
  assert.deepEqual([...new Set(frames.map((f) => f.head.lon))], [121, 121.008])
})

test('only one unambiguous movement can link adjacent samples', () => {
  const samples = path([0, 121], [1, 121.002], [2, 121.004], [3, 121.006])
  assert.deepEqual(links(move(0, 2), move(2, 4), samples), [false, true, false, true])
  assert.deepEqual(links(move(0, 4), move(1, 3), samples), [false, false, false, false])
  const conflict = path([1.5, 121.003])
  for (const events of [[], [move(0, 4)]]) {
    assert.deepEqual(links(...events, samples, conflict), [false, false, false, false, true])
  }
  const visit = {
    startTime: stamp(1.5),
    endTime: stamp(2),
    startTimeTimezoneUtcOffsetMinutes: 480,
    visit: { location: '25,121.003' },
  }
  assert.deepEqual(links(move(0, 4), samples, visit), [false, true, false, false, true])
})

test('path-only fallback links within each window and leaves the art print untouched', () => {
  const a = path([1, 121.003], [0, 121])
  const b = path([3, 121.009], [2, 121.006], [3, 121.009])
  const [month] = album(b, a).months
  assert.deepEqual(
    month.dots.map((d) => d.link),
    [false, false, false, false],
  )
  assert.deepEqual(
    track(month).map((p) => p.link),
    [false, true, false, true],
  )
  assert.deepEqual(links(path([0, 121], [6, 121.002], [7, 121.2])), [false, false, false])
  const { shots } = makeJourney(selectDay(month, 29), true)
  assert.ok(shots[0].detail)
  assert.ok(playback(shots[0]).some((f) => f.moving))
})

test('day selection cuts a path at local midnight without changing the full month', () => {
  const [month] = album(path([0, 121], [1, 121.002], [2, 121.004], [3, 121.006])).months
  const all = track(month)
  assert.equal(all[2].link, true)
  const day = selectDay(month, 29)
  assert.deepEqual(track(day.months[0]), [{ ...all[2], link: false }, all[3]])
  assert.ok(playback(makeJourney(day, true).shots[0]).every((f) => f.day === 29))
  assert.deepEqual(track(month), all)
  assert.deepEqual(track(selectDay(month, 27).months[0]), [])
})

test('close-ups follow time and include each point once before the overview', () => {
  // The longer, higher-scoring ride comes later. Ordering must follow time.
  const rows = [
    path([9, 121.1], [8, 121.08], [7, 121.06]),
    path([2, 121], [3, 121.002]),
    path([4, 121.04]),
  ]
  const day = selectDay(album(...rows).months[0], 29)
  const rides = makeJourney(day, true).shots.filter((s) => !s.overview)
  assert.equal(rides.filter((s) => s.detail).length, 2)
  assert.deepEqual(
    rides.flatMap((s) => s.points),
    track(day.months[0]),
  )
  const full = album(...rows)
  const { shots } = makeJourney(full)
  assert.deepEqual(
    shots.filter((s) => !s.overview).flatMap((s) => s.points),
    track(full.months[0]),
  )
  assert.deepEqual(shots.at(-1)!.points, track(full.months[0]))
  assert.equal(locate(shots.at(-1)!, shots.at(-1)!.start), null)
})

test('a path-only window crossing a month boundary starts a new line on each print', () => {
  const { months } = album(path([1440, 121], [1441, 121.002], [1442, 121.004], [1443, 121.006]))
  assert.deepEqual(
    months.map((m) => m.month),
    [2, 3],
  )
  for (const m of months)
    assert.deepEqual(
      track(m).map((p) => p.link),
      [false, true],
    )
})

test('thinning a dense month keeps coordinates aligned and never links across omitted samples', () => {
  const [month] = album({
    startTime: '2024-02-01T00:00:00+08:00',
    timelinePath: Array.from({ length: 4001 }, (_, i) => ({
      durationMinutesOffsetFromStartTime: i,
      point: '25,' + (121 + i / 10000),
    })),
  }).months
  const points = track(month)
  assert.ok(points.length > 1 && points.length < month.samples)
  assert.equal(points.length, month.dots.length)
  for (const p of points) {
    assert.equal(p.link, false)
    const minute = Math.round(p.at * month.days * 1440)
    assert.ok(Math.abs(p.lon - (121 + minute / 10000)) < 1e-9)
  }
})

test('a short date-line crossing stays near 180 degrees during interpolation', () => {
  const [ride] = makeJourney(album(path([0, 179.99, 0], [1, -179.99, 0]))).shots
  assert.ok(Math.abs(ride.frame.lon) > 179.99 && ride.frame.width < 500)
  const frames = playback(ride)
  assert.ok(frames.every((f) => Math.abs(f.head.lon) >= 179.99 - 1e-9))
  assert.ok(frames.some((f) => f.moving && Math.abs(f.head.lon) > 179.999))
})

test('a long jump splits the frame and never becomes a simulated flight', () => {
  const { shots } = makeJourney(album(move(0, 4), path([0, 121], [1, 121.01], [2, 140], [3, 140.01])))
  const rides = shots.filter((s) => !s.overview)
  assert.deepEqual(
    rides.map((s) => s.points.map((p) => p.link)),
    [
      [false, true],
      [false, true],
    ],
  )
  assert.ok(rides.every((s) => s.frame.width < 100))
  assert.ok(shots.at(-1)!.overview)
})

test('pages hold separately, preserve empty months and switch at exact shot boundaries', () => {
  const month = (i: number) => ({
    startTime: new Date(Date.UTC(2023, i, 1)).toISOString(),
    timelinePath: [{ durationMinutesOffsetFromStartTime: 0, point: 'geo:25,121' }],
  })
  const story = makeJourney(album(month(15), month(0)))
  assert.deepEqual(
    story.chapters.map((c) => c.months.length),
    [15, 1],
  )
  assert.deepEqual(
    story.shots.filter((s) => s.overview).map((s) => s.points.length),
    [1, 1],
  )
  const empty = story.shots[1]
  assert.deepEqual(empty.points, [])
  assert.equal(locate(empty, empty.start), null)
  story.shots.forEach((shot, i) => {
    assert.equal(shot.start, story.shots[i - 1]?.end ?? 0)
    assert.ok(shot.end > shot.start)
    assert.equal(sceneAt(story, shot.start), i)
    assert.equal(sceneAt(story, shot.end), Math.min(i + 1, story.shots.length - 1))
  })
  assert.equal(story.shots.at(-1)!.end, story.duration)
  assert.throws(() => album(), /format/)
  assert.throws(() => album(path()), /empty/)
})
