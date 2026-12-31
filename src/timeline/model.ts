// This module is called in a short-lived, dedicated worker for personal imports.
// Monthly prints use normalized positions. The switchable map also needs rounded WGS84 points locally.
type XY = [number, number]
type RecordValue = Record<string, unknown>
type Span = {
  start: number
  end: number
  offset: number
  visit: boolean
  point?: XY
  finish?: XY
  level: number
}
type Sample = { time: number; point: XY; offset: number; window?: number }
type RawDot = { time: number; at: number; point: XY; stay: number; link: boolean; previous?: RawDot }
type Bucket = {
  index: number
  hours: number[]
  dots: RawDot[]
  events: number
  dayCount: number
  samples: number
}
export type Dot = { x: number; y: number; at: number; stay: number; link: boolean }
export type Month = {
  year: number
  month: number
  days: number
  count: number
  events: number
  samples: number
  hours: number[]
  geography?: XY[]
  mapLinks?: boolean[]
  dots: Dot[]
  zoom: number
  focus: XY
}
export type Album = { months: Month[]; points: number; visits: number; moves: number; skipped: number }

const rec = (value: unknown): RecordValue =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as RecordValue) : {}
const minute = 60000,
  day = 86400000
function num(value: unknown) {
  return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    ? Number(value)
    : NaN
}
function timestamp(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(value)) return NaN
  // Date.parse silently rolls February 30 into March on some engines.
  const dayOfMonth = Number(value.slice(8, 10))
  const days = new Date(Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)), 0)).getUTCDate()
  if (dayOfMonth < 1 || dayOfMonth > days) return NaN
  const n = Date.parse(/[Zz]|[+-]\d\d:?\d\d$/.test(value) ? value : value + 'Z')
  return n >= 0 && n < Date.UTC(2100, 0) ? n : NaN
}
function offsetOf(row: RecordValue) {
  const hint = num(row.startTimeTimezoneUtcOffsetMinutes)
  if (Number.isInteger(hint) && Math.abs(hint) <= 840) return hint
  const m = String(row.startTime).match(/([+-])(\d\d):?(\d\d)$/)
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0
}
function coord(value: unknown): XY | undefined {
  const s = typeof value === 'string' ? value : rec(value).latLng
  if (typeof s !== 'string') return
  const m = s.match(/^\s*(?:geo:)?\s*([+-]?\d+(?:\.\d+)?)°?\s*,\s*([+-]?\d+(?:\.\d+)?)°?\s*$/i)
  if (!m) return
  const [lat, lon] = [Number(m[1]), Number(m[2])]
  if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return [lon, lat]
}
const wrap = (angle: number) => ((angle + 540) % 360) - 180
function jump(a: Sample, b: Sample) {
  const dx = wrap(a.point[0] - b.point[0]) * Math.cos(((a.point[1] + b.point[1]) * Math.PI) / 360)
  const metres = 111320 * Math.hypot(dx, a.point[1] - b.point[1])
  return metres > Math.min(12000, (b.time - a.time) * 0.06 + 40)
}
function monthOf(local: number) {
  const d = new Date(local)
  return 12 * d.getUTCFullYear() + d.getUTCMonth()
}
const startOf = (i: number) => Date.UTC(Math.floor(i / 12), i % 12, 1)

function bucket(index: number): Bucket {
  const dayCount = (startOf(index + 1) - startOf(index)) / day
  return { index, hours: Array(dayCount * 24).fill(0), dots: [], dayCount, events: 0, samples: 0 }
}
function monthPrint(b: Bucket, map: boolean): Month {
  const { index, hours, dayCount } = b
  let count = 0
  for (let h = 0; h < hours.length; h += 24) if (hours.slice(h, h + 24).some(Boolean)) count++
  const month: Month = {
    year: Math.floor(index / 12),
    month: (index % 12) + 1,
    days: dayCount,
    hours,
    count,
    events: b.events,
    samples: b.samples,
    dots: [],
    zoom: 1,
    focus: [0, 0],
  }
  if (map) {
    month.geography = []
    month.mapLinks = []
  }
  if (!b.dots.length) return month
  // Stable azimuth and one common metres-per-pixel scale for both axes.
  const cos = Math.max(
    0.01,
    Math.cos(((b.dots.reduce((s, p) => s + p.point[1], 0) / b.dots.length) * Math.PI) / 180),
  )
  const origin = b.dots[0].point[0]
  let left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity
  const projected = b.dots.map((p) => {
    const x = wrap(p.point[0] - origin) * cos,
      y = -p.point[1]
    left = Math.min(left, x)
    right = Math.max(right, x)
    bottom = Math.min(bottom, y)
    top = Math.max(top, y)
    return { x, y, at: p.at, stay: p.stay, link: p.link }
  })
  const cx = (left + right) / 2,
    cy = (top + bottom) / 2
  let radius = 0.0007
  for (const p of projected) radius = Math.max(radius, Math.hypot(p.x - cx, p.y - cy))
  const limit = 4000
  const stride = Math.ceil(projected.length / limit)
  for (let i = 0; i < projected.length; i += stride) {
    const p = projected[i]
    p.x = (p.x - cx) / radius
    p.y = (p.y - cy) / radius
    if (stride > 1) p.link = false // Never join across samples omitted for performance.
    if (month.geography) {
      const [x, y] = b.dots[i].point
      const raw = b.dots[i]
      month.geography.push([Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4])
      month.mapLinks!.push(p.link || (stride === 1 && !!raw.previous && raw.previous === b.dots[i - 1]))
    }
    month.dots.push(p)
  }
  if (month.dots.length > 9) {
    const middle = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]
    const x = middle(month.dots.map((p) => p.x)),
      y = middle(month.dots.map((p) => p.y))
    const span = month.dots.map((p) => Math.hypot(p.x - x, p.y - y)).sort((a, b) => a - b)
    const typical = span[Math.floor(0.78 * span.length)]
    if (typical < 0.4) {
      month.focus = [x, y]
      month.zoom = Math.min(150, 1 / Math.max(0.001, typical))
    }
  }
  return month
}

export function readTimeline(json: unknown, map = false): Album {
  const rows = Array.isArray(json) ? json : rec(json).semanticSegments
  if (!Array.isArray(rows) || !rows.length) throw Error('format')
  const spans: Span[] = [],
    samples: Sample[] = []
  const votes = new Map<number, number>()
  let skipped = 0,
    pathWindow = 0
  for (const item of rows) {
    const row = rec(item),
      start = timestamp(row.startTime),
      end = timestamp(row.endTime)
    const offset = offsetOf(row)
    if (!Number.isFinite(start)) {
      skipped++
      continue
    }
    if (Array.isArray(row.timelinePath)) {
      pathWindow++
      for (const raw of row.timelinePath) {
        const sample = rec(raw)
        const point = coord(sample.point)
        const time =
          sample.time !== undefined
            ? timestamp(sample.time)
            : start + num(sample.durationMinutesOffsetFromStartTime) * minute
        if (
          !point ||
          !Number.isFinite(time) ||
          time < start ||
          time > start + day * 7 ||
          (Number.isFinite(end) && time > end)
        ) {
          skipped++
          continue
        }
        samples.push({ time, point, offset, window: pathWindow })
      }
      continue
    }
    const visit = rec(row.visit),
      activity = rec(row.activity)
    const stop = Object.keys(visit).length > 0
    if (
      (!stop && !Object.keys(activity).length) ||
      !Number.isFinite(end) ||
      end < start ||
      end - start > 366 * day
    ) {
      skipped++
      continue
    }
    const v = rec(visit.topCandidate)
    const point = stop ? (coord(v.placeLocation) ?? coord(visit.location)) : coord(activity.start)
    spans.push({
      start,
      end,
      offset,
      point,
      finish: stop ? undefined : coord(activity.end),
      visit: stop,
      level: num(visit.hierarchyLevel) || 0,
    })
    votes.set(offset, (votes.get(offset) ?? 0) + 1)
  }
  spans.sort((a, b) => a.start - b.start || a.level - b.level || b.end - a.end)
  samples.sort((a, b) => a.time - b.time)
  const primary = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0]
  const groups = new Map<number, Bucket>()
  function group(local: number) {
    const i = monthOf(local)
    if (!groups.has(i)) groups.set(i, bucket(i))
    return groups.get(i)!
  }
  function mark(local: number, weight: number) {
    const b = group(local)
    const h = Math.floor((local - startOf(b.index)) / 3600000)
    b.hours[h] += weight
  }
  function dot(time: number, local: number, point: XY, stay: number, link = false) {
    const b = group(local)
    b.dots.push({ time, at: (local - startOf(b.index)) / (day * b.dayCount), point, stay, link })
  }
  let outerUntil = -Infinity,
    visits = 0,
    moves = 0
  const main = spans.filter((s) => {
    if (!s.visit) return true
    if (s.level > 0 && s.end <= outerUntil) return false
    if (s.level === 0) outerUntil = Math.max(outerUntil, s.end)
    return true
  })
  let covered = 0
  for (const s of main) {
    if (s.visit) visits++
    else moves++
    const start = s.start + s.offset * minute,
      end = s.end + s.offset * minute
    const b = group(start)
    b.events++
    mark(start, 1)
    // A time interval colours an hour at most once, even with overlapping visits.
    for (let t = start; t < end || t === start; t = (Math.floor(t / 3600000) + 1) * 3600000) {
      if (++covered > 2000000) throw Error('size')
      const g = group(t)
      const h = Math.floor((t - startOf(g.index)) / 3600000)
      g.hours[h] = Math.max(g.hours[h], 0.18)
    }
    if (s.point) dot(s.start, start, s.point, s.visit ? Math.max(1, (end - start) / minute) : 0)
    if (s.finish) {
      mark(Math.max(start, end - 1), 1)
      dot(s.end, Math.max(start, end - 1), s.finish, 0)
    }
  }
  let cursor = 0,
    active: Span[] = []
  let prev: { sample: Sample; movement: Span; dot: RawDot; month: number } | undefined
  let pathPrev: { sample: Sample; dot: RawDot; month: number } | undefined
  // Path windows and visit/activity segments overlap; join by timestamp, never input order.
  for (let i = 0; i < samples.length;) {
    const t = samples[i].time
    let j = i + 1
    while (j < samples.length && Math.floor(samples[j].time / minute) === Math.floor(t / minute)) j++
    const unique = new Map<string, Sample>()
    for (let k = i; k < j; k++) {
      const key = samples[k].point.join(',')
      if (!unique.has(key)) unique.set(key, samples[k])
    }
    const ambiguous = unique.size !== 1
    if (ambiguous) prev = pathPrev = undefined
    for (const sample of unique.values()) {
      while (cursor < main.length && main[cursor].start <= sample.time) active.push(main[cursor++])
      active = active.filter((s) => s.end > sample.time)
      const moving = active.filter((s) => !s.visit)
      const movement = moving.length === 1 ? moving[0] : undefined
      const offset = movement?.offset ?? active[0]?.offset ?? primary ?? sample.offset
      const local = sample.time + offset * minute
      const b = group(local)
      b.samples++
      mark(local, 2)
      const link = Boolean(
        prev &&
        movement &&
        prev.movement === movement &&
        prev.month === b.index &&
        sample.time - prev.sample.time <= 5 * minute &&
        !jump(prev.sample, sample),
      )
      dot(sample.time, local, sample.point, 0, link)
      const current = b.dots.at(-1)!
      // Group endpoints and visits are interleaved only after path links have been established.
      if (link && prev) current.previous = prev.dot
      // Some exports contain only path windows, with no movement events.
      // Use the same temporal and spatial guards, never bridge separate windows.
      if (map && !spans.length && !ambiguous) {
        if (
          pathPrev &&
          pathPrev.month === b.index &&
          pathPrev.sample.window === sample.window &&
          sample.time - pathPrev.sample.time <= 5 * minute &&
          !jump(pathPrev.sample, sample)
        ) {
          current.previous = pathPrev.dot
        }
        pathPrev = { sample, dot: current, month: b.index }
      }
      prev = !ambiguous && movement ? { sample, movement, dot: current, month: b.index } : undefined
    }
    i = j
  }
  if (!groups.size) throw Error('empty')
  const ids = [...groups.keys()].sort((a, b) => a - b)
  const first = ids[0],
    last = ids.at(-1)!
  if (last - first >= 600) throw Error('span')
  const months: Month[] = []
  for (let i = first; i <= last; i++) {
    const b = groups.get(i) ?? bucket(i)
    b.dots.sort((a, b) => a.at - b.at || a.time - b.time)
    for (let j = 0; j < b.dots.length; j++) {
      const p = b.dots[j]
      if (p.link && p.previous !== b.dots[j - 1]) p.link = false
    }
    months.push(monthPrint(b, map))
  }
  return { months, points: samples.length, visits, moves, skipped }
}
