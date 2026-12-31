import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTimeline } from '../src/timeline/model.ts'
import { makeStory, monthName, position } from '../src/timeline/story.ts'

// Synthetic minutes around midnight on leap day in UTC+08.
const time = (minute: number) => new Date(Date.UTC(2024, 1, 29, 15, 57 + minute)).toISOString()
const walk = (from = 0, to = 30) => ({
  startTime: time(from),
  endTime: time(to),
  activity: { type: 'WALKING' },
})
const path = (...minutes: number[]) => ({
  startTime: time(0),
  timelinePath: minutes.map((m) => ({
    durationMinutesOffsetFromStartTime: String(m),
    point: 'geo:32.789123,' + (134.234567 + m / 1000),
  })),
})
const visit = (from: number, to: number, hierarchyLevel = 0) => ({
  startTime: time(from),
  endTime: time(to),
  visit: {
    hierarchyLevel,
    topCandidate: { placeID: 'private-id', placeLocation: '32.789123,134.234567' },
  },
})

test('path windows and samples sort by time across both input formats', () => {
  const album = readTimeline({ semanticSegments: [path(4, 2), walk(), path(3, 1)] })
  assert.deepEqual(album, readTimeline([walk(), path(1, 2, 3, 4)]))
  const { dots } = album.months[0]
  assert.ok(dots.every((p, i) => i === 0 || (p.at > dots[i - 1].at && p.x > dots[i - 1].x)))
  assert.deepEqual(
    dots.map((p) => p.link),
    [false, true, true, true],
  )
})

test('local time splits a movement across leap day and March without joining the two prints', () => {
  const samples = path(1, 2, 3, 4)
  const album = readTimeline([{ ...walk(), startTimeTimezoneUtcOffsetMinutes: 480 }, samples])
  assert.deepEqual(album, readTimeline([{ ...walk(), startTime: '2024-02-29T23:57:00+08:00' }, samples]))
  assert.deepEqual(album.months.map(monthName), ['2024.02', '2024.03'])
  const [feb, mar] = album.months
  assert.equal(feb.hours.length, 29 * 24)
  assert.ok(feb.hours.at(-1)! > 0 && mar.hours[0] > 0)
  assert.equal(mar.dots[0].at, 0)
  for (const month of album.months) {
    assert.equal(month.count, 1)
    assert.deepEqual(
      month.dots.map((p) => p.link),
      [false, true],
    )
  }
})

test('bad formats and wholly unusable data fail, mixed imports keep valid observations', () => {
  for (const input of [null, {}, [], { semanticSegments: 'bad' }])
    assert.throws(() => readTimeline(input), /format/)
  const invalid = [
    { ...walk(), startTime: 'broken' },
    walk(5, 1),
    {
      ...walk(0, 2),
      timelinePath: [
        { point: '91,10', time: time(1) },
        { point: '23,181', time: time(1) },
        { point: '23,10', time: time(3) },
      ],
    },
  ]
  assert.throws(() => readTimeline(invalid), /empty/)
  assert.deepEqual(readTimeline([...invalid, path(0)]), { ...readTimeline([path(0)]), skipped: 5 })
})

test('impossible dates cannot roll into a different month', () => {
  for (const date of ['2024-02-30', '2023-02-29', '2024-04-31']) {
    const row = { ...path(0), startTime: date + 'T23:57:00+08:00' }
    assert.throws(() => readTimeline([row]), /empty/)
  }
})

test('contained visits count once and a standalone child remains visible', () => {
  const album = readTimeline([visit(1, 5, 1), visit(12, 15, 1), visit(0, 10)])
  assert.equal(album.visits, 2)
  assert.deepEqual(
    album.months[0].dots.map((p) => p.stay),
    [10, 3],
  )
})

test('links require one continuous movement, nearby times and plausible distances', () => {
  const links = (...rows: unknown[]) => readTimeline(rows).months[0].dots.map((p) => p.link)
  assert.deepEqual(links(path(0, 1)), [false, false])
  assert.deepEqual(links(walk(0, 2), walk(2, 5), path(1, 2)), [false, false])
  assert.deepEqual(links(walk(), walk(1, 3), path(0, 1, 2, 3)), [false, false, false, false])
  assert.deepEqual(links(walk(), path(0, 5, 11, 12)), [false, true, false, true])
  const jump = path(0, 1, 2, 3)
  jump.timelinePath[1].point = 'geo:15,130'
  assert.deepEqual(links(walk(), jump), [false, false, false, true])
})

test('duplicate points collapse and conflicting samples in the same minute break both links', () => {
  const conflict = {
    startTime: time(0),
    timelinePath: [{ time: '2024-02-29T15:58:30Z', point: '32.789123,134.236' }],
  }
  const [m] = readTimeline([walk(), path(0, 1, 2, 2, 3), conflict]).months
  assert.equal(m.samples, 5)
  assert.deepEqual(
    m.dots.map((p) => p.link),
    [false, false, false, false, true],
  )
})

test('drawing data contains normalized coordinates and excludes raw points, timestamps and IDs', () => {
  const album = readTimeline([visit(0, 2), path(2, 3)])
  const serialized = JSON.stringify(album)
  for (const raw of ['private-id', '32.789123', '134.234567', time(0), String(Date.parse(time(0)))])
    assert.ok(!serialized.includes(raw))
  assert.equal(album.months[0].dots.length, 3)
  for (const dot of album.months[0].dots) {
    assert.deepEqual(Object.keys(dot).sort(), ['at', 'link', 'stay', 'x', 'y'])
    assert.ok(Math.hypot(dot.x, dot.y) <= 1 + 1e-12 && dot.at >= 0 && dot.at < 1)
  }
})

function monthSample(index: number) {
  return { ...path(0), startTime: new Date(Date.UTC(2024, index, 1)).toISOString() }
}

test('empty months stay in the calendar and get their own playback interval', () => {
  const album = readTimeline([monthSample(0), monthSample(2)])
  assert.deepEqual(album.months.map(monthName), ['2024.01', '2024.02', '2024.03'])
  const empty = album.months[1]
  assert.deepEqual([empty.count, empty.events, empty.samples, empty.dots.length], [0, 0, 0, 0])
  assert.deepEqual(empty.hours, Array(29 * 24).fill(0))
  const story = makeStory(album)
  const [, start, end] = story.chapters[0].starts
  assert.ok(start < end)
  assert.equal(position(story, (start + end) / 2).month, empty)
})

for (const [count, lengths, duration] of [
  [1, [1], 8],
  [15, [15], 30],
  [16, [15, 1], 38],
] as const) {
  test(`${count} months play through exact chapter boundaries and hold the final frame`, () => {
    const album = readTimeline(Array.from({ length: count }, (_, i) => monthSample(i)))
    const story = makeStory(album)
    assert.equal(story.duration, duration)
    assert.deepEqual(
      story.chapters.map((c) => c.months.length),
      lengths,
    )
    assert.deepEqual(
      story.chapters.flatMap((c) => c.months),
      album.months,
    )
    story.chapters.forEach((chapter, i) => {
      assert.equal(chapter.start, i ? story.chapters[i - 1].end : 0)
      assert.equal(chapter.starts[0], chapter.start)
      chapter.starts.forEach((t, index) => {
        const frame = position(story, t)
        assert.deepEqual(
          [frame.chapter, frame.index, frame.progress, frame.complete],
          [i, index, 0, false],
        )
      })
      assert.ok(chapter.finish < chapter.end)
      assert.ok(position(story, chapter.finish).complete)
    })
    const last = position(story, duration)
    assert.equal(last.month, album.months.at(-1))
    assert.equal(last.progress, 1)
    assert.ok(last.complete)
  })
}
