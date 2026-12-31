import type { Album, Month } from './model'
import { pad } from './story.ts'

export function isoDay(m: Month, day: number): string {
  return `${String(m.year).padStart(4, '0')}-${pad(m.month)}-${pad(day)}`
}

export function dateBounds(album: Album): { from: string; to: string } {
  // The importer orders both months and dots by local calendar time.
  const { months } = album
  const first = months.find((m) => m.dots.length)
  if (!first) {
    const last = months.at(-1)
    return {
      from: months.length ? isoDay(months[0], 1) : '',
      to: last ? isoDay(last, last.days) : '',
    }
  }
  let i = months.length - 1
  while (!months[i].dots.length) i--
  const last = months[i]
  return {
    from: isoDay(first, 1 + Math.floor(first.dots[0].at * first.days)),
    to: isoDay(last, 1 + Math.floor(last.dots.at(-1)!.at * last.days)),
  }
}

function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

// MAP uses rendered observations. The import's raw event totals cannot be split by day.
export function sliceDates(album: Album, from: string, to: string): Album {
  const result: Album = { months: [], points: 0, visits: 0, moves: 0, skipped: 0 }
  if (!validDay(from) || !validDay(to) || from > to) return result
  // UTC is only a calendar ruler. Dot.at already includes the source's local offset.
  const end = Date.parse(to) + 86400000
  for (const m of album.months) {
    const first = isoDay(m, 1)
    const last = isoDay(m, m.days)
    if (first > to || last < from) continue
    const startDay = from > first ? Number(from.slice(-2)) - 1 : 0
    const endDay = to < last ? Number(to.slice(-2)) : m.days
    const hours = m.hours.map((h, i) => (i >= startDay * 24 && i < endDay * 24 ? h : 0))
    let count = 0
    for (let i = startDay; i < endDay; i++) if (hours.slice(i * 24, (i + 1) * 24).some(Boolean)) count++

    const month: Month = {
      ...m,
      hours,
      count,
      dots: [],
      samples: 0,
      events: 0,
      focus: [0, 0],
      zoom: 1,
    }
    if (m.geography) month.geography = []
    if (m.mapLinks) month.mapLinks = []
    const until = end - Date.parse(first)
    let previous = -2
    m.dots.forEach((d, i) => {
      const day = d.at * m.days
      if (day < startDay || day >= endDay) return
      const adjacent = previous === i - 1
      const remaining = (until - Math.round(day * 86400000)) / 60000
      month.dots.push({ ...d, link: adjacent && d.link, stay: Math.min(d.stay, remaining) })
      if (m.geography) month.geography!.push([...m.geography[i]])
      if (m.mapLinks) month.mapLinks!.push(adjacent && m.mapLinks[i])
      previous = i
    })
    month.samples = month.dots.length
    result.points += month.dots.length
    result.months.push(month)
  }
  return result
}
