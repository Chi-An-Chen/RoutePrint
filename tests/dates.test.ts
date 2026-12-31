import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dateBounds, isoDay, sliceDates } from '../src/timeline/dates.ts'
import { readTimeline } from '../src/timeline/model.ts'

const path = (startTime: string, ...minutes: number[]) => ({
  startTime,
  timelinePath: minutes.map((durationMinutesOffsetFromStartTime, i) => ({
    durationMinutesOffsetFromStartTime,
    point: `geo:25,${121 + i / 1000}`,
  })),
})
const noLocation = (startTime: string) => ({
  startTime,
  endTime: startTime,
  activity: { type: 'WALKING' },
})
const empty = { months: [], points: 0, visits: 0, moves: 0, skipped: 0 }

test('bounds follow the first and last local observations, ignoring unlocated outer months', () => {
  const rows = [noLocation('2023-12-01T00:00:00Z'), noLocation('2024-02-14T00:00:00Z')]
  const blank = readTimeline(rows, true)
  assert.deepEqual(dateBounds(empty), { from: '', to: '' })
  assert.deepEqual(dateBounds(blank), { from: '2023-12-01', to: '2024-02-29' })
  assert.equal(isoDay(blank.months[1], 9), '2024-01-09')
  const album = readTimeline([...rows, path('2024-01-02T00:00:00Z', 0, 1440)], true)
  assert.deepEqual(dateBounds(album), { from: '2024-01-02', to: '2024-01-03' })
})

test('a single local day includes midnight, excludes the next midnight and breaks incoming links', () => {
  const rows = [path('2024-02-28T23:59:00+08:00', 0, 1, 2, 1440, 1441)]
  const album = readTimeline(rows, true)
  const original = structuredClone(album)
  assert.deepEqual(dateBounds(album), { from: '2024-02-28', to: '2024-03-01' })
  const day = sliceDates(album, '2024-02-29', '2024-02-29')
  assert.equal(day.months.length, 1)
  const [feb] = day.months
  assert.equal(day.points, 3)
  assert.equal(feb.days, 29)
  assert.equal(feb.count, 1)
  assert.equal(feb.hours.length, 29 * 24)
  assert.ok(feb.hours.slice(0, 28 * 24).every((h) => h === 0))
  assert.deepEqual(feb.hours.slice(-24), album.months[0].hours.slice(-24))
  assert.deepEqual(feb.dots, album.months[0].dots.slice(1))
  assert.deepEqual(feb.geography, album.months[0].geography!.slice(1))
  assert.deepEqual(album.months[0].mapLinks, [false, true, true, false])
  assert.deepEqual(feb.mapLinks, [false, true, false])
  assert.deepEqual(dateBounds(day), { from: '2024-02-29', to: '2024-02-29' })
  feb.hours[0]++
  feb.dots[0].stay++
  feb.geography![0][0]++
  feb.mapLinks![0] = true
  assert.deepEqual(album, original)
})

test('a movement spanning midnight retains only genuine links within the selected date', () => {
  const samples = path('2024-03-10T23:59:00-07:00', 0, 1, 2)
  const album = readTimeline(
    [samples, { ...noLocation(samples.startTime), endTime: '2024-03-11T00:02:00-07:00' }],
    true,
  )
  const [m] = sliceDates(album, '2024-03-11', '2024-03-11').months
  assert.deepEqual(
    album.months[0].dots.map((p) => p.link),
    [false, true, true],
  )
  assert.deepEqual(
    m.dots.map((p) => p.link),
    [false, true],
  )
  assert.deepEqual(m.mapLinks, [false, true])
})

test('an inclusive year-spanning range preserves intervening empty months and trims both ends', () => {
  const album = readTimeline(
    [path('2023-12-30T23:59:00Z', 0, 1), path('2024-02-01T23:59:00Z', 0, 1)],
    true,
  )
  const result = sliceDates(album, '2023-12-31', '2024-02-01')
  assert.deepEqual(
    result.months.map((m) => [m.month, m.count, m.dots.length]),
    [
      [12, 1, 1],
      [1, 0, 0],
      [2, 1, 1],
    ],
  )
  assert.equal(result.points, 2)
  assert.ok(result.months[2].hours.slice(24).every((h) => h === 0))
  assert.deepEqual(result.months[1].geography, [])
  assert.deepEqual(result.months[1].mapLinks, [])
  assert.deepEqual(sliceDates(album, '2024-01-01', '2024-01-31').months, [result.months[1]])
})

test('stays end at the selected cutoff, including when the visit spans months', () => {
  const album = readTimeline(
    [
      {
        startTime: '2024-02-29T23:45:00+08:00',
        endTime: '2024-03-02T01:00:00+08:00',
        visit: { location: 'geo:25,121' },
      },
    ],
    true,
  )
  const result = sliceDates(album, '2024-02-29', '2024-03-01')
  assert.equal(result.months[0].dots[0].stay, 1440 + 15)
  assert.equal(album.months[0].dots[0].stay, 1440 + 75)
  assert.equal(result.months[1].count, 1)
  assert.equal(result.months[1].dots.length, 0)
})

test('invalid, reversed and disjoint intervals return an empty album', () => {
  const album = readTimeline([path('2024-02-29T00:00:00Z', 0)], true)
  for (const value of [
    '',
    '2024-2-01',
    '2024-02-30',
    '2023-02-29',
    '2024-04-31',
    '2024-02-01T00:00:00Z',
  ]) {
    assert.deepEqual(sliceDates(album, value, '2025-01-01'), empty)
    assert.deepEqual(sliceDates(album, '2023-01-01', value), empty)
  }
  assert.deepEqual(sliceDates(album, '2024-02-29', '2024-02-28'), empty)
  assert.deepEqual(sliceDates(album, '2024-03-01', '2024-03-31'), empty)
})
