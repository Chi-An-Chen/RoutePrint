import { readTimeline } from './model'
import rail from './data/rail.json'

// Fictional journeys. Rail geometry sampled from © OpenStreetMap contributors,
// ODbL 1.0, https://www.openstreetmap.org/copyright. Times are illustrative.
export function mapExample() {
  const rows: unknown[] = []
  function ride(departure: string, stay: number, track: number[][]) {
    const startTime = departure + ':00+08:00'
    const local = (minutes: number) =>
      new Date(Date.parse(startTime) + (minutes + 480) * 60000).toISOString().slice(0, 19) + '+08:00'
    const timelinePath = track.map(([lon, lat], durationMinutesOffsetFromStartTime) => ({
      point: 'geo:' + lat + ',' + lon,
      durationMinutesOffsetFromStartTime,
    }))
    const start = timelinePath[0].point
    const end = timelinePath.at(-1)!.point
    // The movement window is half-open. Keep the final sample inside it.
    const endTime = local(timelinePath.length)
    rows.push(
      { startTime: local(-12), endTime: startTime, visit: { topCandidate: { placeLocation: start } } },
      { startTime, endTime, activity: { start, end } },
      { startTime, endTime, timelinePath },
      {
        startTime: endTime,
        endTime: local(timelinePath.length + stay),
        visit: { topCandidate: { placeLocation: end } },
      },
    )

    // Other fictional visits give the monthly dial a calendar to read.
    // They are independent stops at rail sample points, never extra track.
    const month = Number(departure.slice(5, 7))
    const day = Number(departure.slice(8, 10))
    const max = new Date(Date.UTC(2026, month, 0)).getUTCDate()
    for (let d = month === 3 ? day + 1 : 1; d <= max; d++) {
      if (d === day || (d * 7 + month) % 5 === 0) continue
      const offset = ((d - day) * 24 - Number(departure.slice(11, 13))) * 60
      for (const hour of [8, 16]) {
        const index = (d * 13 + month * 7 + hour) % timelinePath.length
        const start = offset + hour * 60 + ((d * 13 + hour * 7) % 60)
        rows.push({
          startTime: local(start),
          endTime: local(start + 25 + ((d * month * hour) % 230)),
          visit: { topCandidate: { placeLocation: timelinePath[index].point } },
        })
      }
    }
  }

  // 台北車站 → 淡水
  ride('2026-03-14T14:02', 95, rail.lines[0].points)

  // 瑞芳 → 菁桐
  ride('2026-04-19T09:32', 72, rail.lines[1].points)

  // 高鐵臺中站 → 北屯總站
  ride('2026-05-16T11:08', 50, rail.lines[2].points)

  // 前鎮之星 → 愛河之心
  ride('2026-06-21T16:28', 84, rail.lines[3].points)

  return readTimeline(rows, true)
}
