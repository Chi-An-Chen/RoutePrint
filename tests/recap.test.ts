import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeRecap } from '../src/timeline/recap.ts'
import { readTimeline } from '../src/timeline/model.ts'
import { sliceDates } from '../src/timeline/dates.ts'
import { cameraAt } from '../src/timeline/camera.ts'
import { locate, sceneAt, track } from '../src/timeline/journey.ts'

function row(m: number, n = 14, x = 121) {
  const startTime = new Date(Date.UTC(2020, m, 11, 6)).toISOString()
  return {
    startTime,
    timelinePath: Array.from({ length: n }, (_, j) => ({
      point: 'geo:25,' + (x + j * 0.0015),
      durationMinutesOffsetFromStartTime: j,
    })),
  }
}
test('one 900-frame film for a multi-page history, with a chronological edit and a complete final map', () => {
  const album = readTimeline(
    Array.from({ length: 31 }, (_, m) => row(m, 12 + (m % 4), m === 14 ? 140 : 121 + 0.15 * (m % 4))),
    true,
  )
  const recap = makeRecap(album)
  assert.equal(recap.duration, 30)
  assert.equal(recap.chapters.length, 1)
  const scenes = recap.shots.slice(0, -1)
  assert.equal(scenes.length, 6)
  assert.ok(scenes.some((s) => s.points[0].lon === 140))
  assert.equal(scenes[0].start, 0)
  const end = recap.shots.at(-1)!
  assert.ok(end.overview)
  assert.equal(end.end, 30)
  assert.ok(end.end - end.start - end.lead! >= 2.49)
  assert.deepEqual(end.points, album.months.flatMap(track))
  for (const [i, s] of scenes.entries()) {
    assert.equal(s.end, recap.shots[i + 1].start)
    assert.ok(s.start + s.lead! < s.end)
    assert.equal(s.points[0].link, false)
    if (i) assert.ok(album.months.indexOf(s.month) >= album.months.indexOf(scenes[i - 1].month))
    if (s.detail) assert.ok(s.points.slice(1).every((p) => p.link))
  }
  for (let frame = 0; frame < 900; frame++) {
    const t = frame / 30
    const i = sceneAt(recap, t)
    const { frame: f, phase } = cameraAt(recap.shots, i, t)
    assert.ok(Number.isFinite(f.lon) && Number.isFinite(f.lat) && f.width > 0)
    if (phase < 1 && !recap.shots[i].overview)
      assert.deepEqual(locate(recap.shots[i], t)?.head, recap.shots[i].points[0])
  }
  assert.deepEqual(makeRecap(album), recap)
})
test('one isolated point remains a stop without a fictional tour', () => {
  const album = readTimeline([row(0, 1)], true)
  const result = makeRecap(album)
  assert.equal(result.duration, 30)
  assert.equal(result.shots.length, 2)
  assert.ok(!result.shots[0].detail)
  assert.deepEqual(locate(result.shots[0], 12)!.head, result.shots[0].points[0])
})
test('a recap and its geographic overview are confined to the selected dates', () => {
  const album = readTimeline([row(0), row(1), row(2), row(3)], true)
  const selected = sliceDates(album, '2020-02-11', '2020-03-11')
  const result = makeRecap(selected)
  assert.deepEqual(result.bounds, { from: '2020-02-11', to: '2020-03-11' })
  assert.deepEqual(result.shots.at(-1)!.points, selected.months.flatMap(track))
  assert.throws(() => makeRecap(sliceDates(album, '2020-01-01', '2020-01-05')), /empty/)
})
