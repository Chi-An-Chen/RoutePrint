import type { Album, Month } from './model'
import type { Chapter, Story } from './story'

export type Point = { lon: number; lat: number; at: number; stay: number; link: boolean }
export type Frame = { lon: number; lat: number; width: number }
export type Shot = {
  start: number
  // Camera travel is reserved before playback. No synthetic fixes are created.
  lead?: number
  end: number
  month: Month
  frame: Frame
  points: Point[]
  stops: number[]
  detail: boolean
  overview: boolean
}
export type Journey = Story & { shots: Shot[]; recap?: boolean; bounds?: { from: string; to: string } }

export const wrap = (angle: number) => ((angle + 540) % 360) - 180
export const aspect = (lat: number) => Math.max(0.07, Math.cos((lat * Math.PI) / 180))
export const distance = (a: Pick<Point, 'lon' | 'lat'>, b: Pick<Point, 'lon' | 'lat'>) =>
  111.32 * Math.hypot(wrap(a.lon - b.lon) * aspect((a.lat + b.lat) / 2), a.lat - b.lat)

export function track(m: Month): Point[] {
  return (m.geography ?? []).map(([lon, lat], i) => {
    const d = m.dots[i]
    return { lon, lat, at: d.at, stay: d.stay, link: m.mapLinks?.[i] ?? d.link }
  })
}

// Fit a geographic extent into the central part of a portrait print. Width in km.
// Unwrap around the first longitude so a trip across the date line stays local.
export function view(points: Point[]): Frame {
  if (!points.length) return { lon: 121, lat: 24, width: 410 }
  const origin = points[0].lon
  let w = 0,
    e = 0,
    n = -90,
    s = 90
  for (const p of points) {
    const x = wrap(p.lon - origin)
    w = Math.min(w, x)
    e = Math.max(e, x)
    n = Math.max(n, p.lat)
    s = Math.min(s, p.lat)
  }
  const lon = wrap(origin + (e + w) / 2),
    lat = (s + n) / 2
  const taiwan = lon > 118.2 && lon < 122.2 && lat > 21.7 && lat < 26.5
  const eastAsia = lon > 125 && lon < 150 && lat > 24 && lat < 48
  // Allow room for a second zoom during follow. The embedded regional
  // satellite overview has much lower resolution than the island sheets.
  const min = taiwan ? 5.5 : eastAsia ? 96 : 310
  return {
    lon,
    lat,
    width: Math.max(min, (e - w) * 111.32 * aspect(lat) * 1.5, (n - s) * 111.32 * 1.09),
  }
}
const dayOf = (p: Point, m: Month) => 1 + Math.floor(p.at * m.days)
export function selectDay(m: Month, day: number): Album {
  const indexes = m.dots.flatMap((p, i) => (Math.floor(p.at * m.days) + 1 === day ? [i] : []))
  const dots = indexes.map((i, k) => ({ ...m.dots[i], link: k > 0 && m.dots[i].link }))
  const geography = m.geography ? indexes.map((i) => m.geography![i]) : undefined
  const mapLinks = indexes.map((i, k) => k > 0 && (m.mapLinks?.[i] ?? m.dots[i].link))
  return {
    months: [{ ...m, count: 1, dots, geography, mapLinks }],
    points: dots.length,
    visits: 0,
    moves: 0,
    skipped: 0,
  }
}

// Overview time is compressed. Inside a close-up, travel time and distance
// both contribute so a long pause never stalls the film.
export function weights(pts: Point[], detail: boolean, m: Month) {
  let acc = 0
  const stops = pts.map((p, i) => {
    if (!i) return 0
    const a = pts[i - 1]
    const gap = Math.max(0, (p.at - a.at) * m.days * 1440)
    acc += p.link
      ? (detail ? 1 : 2.8) * Math.sqrt(0.04 + distance(a, p) + gap * 0.17)
      : 0.25 + (p.stay ? 0.2 : 0) + Math.min(1, Math.log1p(gap) * 0.12)
    return acc
  })
  return stops.map((s) => s / (acc || 1))
}

function regions(pts: Point[], dayOnly: boolean) {
  const parts: Point[][] = [[]]
  pts.forEach((p, i) => {
    // A discontinuity reframes the map, without drawing a line between places.
    if (i && !p.link && distance(pts[i - 1], p) > (dayOnly ? 65 : 475) && parts.length < 12)
      parts.push([])
    parts.at(-1)!.push(p)
  })
  return parts
}

function sequences(pts: Point[]) {
  const chains: { first: number; last: number; length: number; score: number }[] = []
  for (let i = 1; i < pts.length; i++) {
    if (!pts[i].link) continue
    const first = i - 1
    let length = 0
    while (i < pts.length && pts[i].link) {
      length += distance(pts[i - 1], pts[i])
      i++
    }
    const last = --i
    if (length >= 0.12)
      chains.push({ first, last, length, score: Math.sqrt(length) * Math.log2(2 + last - first) })
  }
  return chains.sort((a, b) => b.score - a.score)
}

export function leadTime(prev: Frame | undefined, next: Frame) {
  if (!prev) return 0
  const span = distance(prev, next)
  const ratio = Math.max(prev.width, next.width, span * 1.8) / Math.min(prev.width, next.width)
  return Math.min(2.9, 0.74 + 0.3 * Math.log2(ratio) + 0.34 * Math.min(1, span / next.width))
}
export function makeJourney(album: Album, dayOnly = false): Journey {
  const shots: Shot[] = [],
    chapters: Chapter[] = []
  let time = 0
  for (let page = 0; page < album.months.length; page += 15) {
    const months = album.months.slice(page, page + 15)
    const c: Chapter = { start: time, end: time, finish: time, months, starts: [] }
    const pagePoints: Point[] = []
    for (const m of months) {
      const pts = track(m)
      pagePoints.push(...pts)
      c.starts.push(time)
      const push = (points: Point[], frame: Frame, secs: number, detail = false, overview = false) => {
        const start = time
        const lead = leadTime(shots.at(-1)?.frame, frame)
        time += secs + lead
        shots.push({
          lead,
          start,
          end: time,
          points,
          month: m,
          frame,
          detail,
          overview,
          stops: weights(points, detail, m),
        })
      }
      if (!pts.length) {
        push([], view([]), 1.3)
        continue
      }
      const parts = regions(pts, dayOnly)
      for (const part of parts) {
        const frame = view(part)
        const count = dayOnly ? 4 : part.length > 400 ? 2 : 1
        const picks = sequences(part)
          .slice(0, count)
          .sort((a, b) => a.first - b.first)
        // Keep every point. Slow down for representative connected runs and
        // let the surrounding points accumulate in an area-wide view.
        const base = dayOnly ? 7 : parts.length > 1 ? 2.6 : 4.2
        if (!picks.length) {
          push(part, frame, base)
          continue
        }
        let from = 0
        for (const run of picks) {
          const before = part.slice(from, run.first)
          const chain = part.slice(run.first, run.last + 1)
          const following = run === picks.at(-1) ? part.slice(run.last + 1) : []
          // Tiny adjacent groups can stay in the same frame as the route.
          const mergeLeft =
            before.length <= 3 && view([...before, ...chain]).width <= view(chain).width * 1.35
          const mergeRight =
            following.length <= 3 && view([...chain, ...following]).width <= view(chain).width * 1.35
          if (before.length && !mergeLeft)
            push(before, frame, Math.max(1.15, (base * before.length) / part.length))
          const focus = [...(mergeLeft ? before : []), ...chain, ...(mergeRight ? following : [])]
          push(
            focus,
            view(focus),
            (dayOnly ? 5 : 2.35) + Math.min(dayOnly ? 5 : 2.1, Math.sqrt(chain.length) * 0.4),
            true,
          )
          from = run.last + 1 + (mergeRight ? following.length : 0)
        }
        if (from < part.length)
          push(part.slice(from), frame, Math.max(1.15, (base * (part.length - from)) / part.length))
      }
    }
    c.finish = time
    const hold = dayOnly ? 2 : 3
    const overview = view(pagePoints)
    const lead = leadTime(shots.at(-1)?.frame, overview)
    time = Math.ceil(time + hold + lead)
    shots.push({
      lead,
      start: c.finish,
      end: time,
      points: pagePoints,
      stops: [],
      month: months.at(-1)!,
      frame: overview,
      detail: false,
      overview: true,
    })
    c.end = time
    chapters.push(c)
  }
  return { duration: time, chapters, shots }
}

export function sceneAt(story: Journey, time: number) {
  let lo = 0,
    hi = story.shots.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (story.shots[mid].end <= time) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function locate(shot: Shot, time: number) {
  if (shot.overview) return null
  const { points, stops } = shot
  const start = shot.start + (shot.lead ?? 0)
  const duration = shot.end - start
  const progress = Math.min(1, Math.max(0, (time - start) / duration))
  const t = Math.min(1, Math.max(0, (progress - 0.085) / 0.8))
  let i = 0
  while (i + 1 < stops.length && stops[i + 1] <= t) i++
  const a = points[i],
    b = points[i + 1]
  if (!a) return null
  const phase = b ? (t - stops[i]) / (stops[i + 1] - stops[i]) : 1
  const mix = b?.link ? phase : 0
  const head = mix
    ? {
        ...a,
        lon: wrap(a.lon + wrap(b.lon - a.lon) * mix),
        lat: a.lat + (b.lat - a.lat) * mix,
        at: a.at + (b.at - a.at) * mix,
        stay: 0,
      }
    : a
  return { i, phase, head, moving: !!b?.link, day: dayOf(head, shot.month) }
}
