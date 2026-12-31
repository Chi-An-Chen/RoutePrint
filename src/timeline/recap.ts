import {
  distance,
  leadTime,
  track,
  view,
  weights,
  type Journey,
  type Point,
  type Shot,
} from './journey.ts'
import type { Album, Month } from './model'
import { dateBounds } from './dates.ts'

type Clip = {
  month: Month
  order: number
  points: Point[]
  value: number
  anchor: Point
  detail: boolean
}

// Split only at genuine breaks. A short recap favours legible continuous
// runs but can still include stops far from the most frequently sampled area.
function candidates(month: Month, idx: number, points: Point[]) {
  const clips: Clip[] = []
  for (let i = 0; i < points.length;) {
    const start = i++
    let km = 0
    while (i < points.length && points[i].link) {
      km += distance(points[i - 1], points[i])
      i++
    }
    const anchor = points[Math.floor((start + i) / 2)]
    const detail = i - start > 1 && km > 0.08
    const value = detail
      ? 1.2 + Math.min(2.4, 0.48 * Math.log2(i - start)) + 0.38 * Math.log1p(Math.min(70, km))
      : 0.22 + Math.min(0.55, 0.063 * Math.log1p(anchor.stay))
    clips.push({
      month,
      order: idx + points[start].at,
      points: points.slice(start, i),
      value,
      anchor,
      detail,
    })
  }
  return clips
}

function select(clips: Clip[]) {
  const chosen: Clip[] = []
  const span = clips.at(-1)!.order - clips[0].order
  // Long histories should not start halfway through the year simply because
  // the first months had fewer fixes. Give the opening period its own slot.
  if (span > 4) {
    const early = clips.filter((c) => c.order <= clips[0].order + 0.14 * span)
    chosen.push(early.reduce((a, b) => (a.value >= b.value ? a : b)))
  }
  while (chosen.length < 6) {
    let best: Clip | undefined,
      score = -1
    for (const c of clips) {
      if (chosen.includes(c)) continue
      let spatial = Infinity,
        temporal = Infinity
      for (const other of chosen) {
        temporal = Math.min(temporal, Math.abs(other.order - c.order))
        spatial = Math.min(spatial, distance(c.anchor, other.anchor))
      }
      if (chosen.length && spatial < 1.5 && (!c.detail || temporal < span * 0.12)) continue
      if (chosen.length && !c.detail && spatial < 30 && chosen.length >= 3) continue
      const separation = Math.min(1, temporal / Math.max(span * 0.22, 0.001))
      const reach = Math.min(1, Math.log1p(spatial) / Math.log(700))
      const quality = c.value * (0.44 + 0.56 * separation) + separation * 1.45 + reach * 4
      if (quality > score) {
        best = c
        score = quality
      }
    }
    if (!best) break
    chosen.push(best)
  }
  return chosen.sort((a, b) => a.order - b.order)
}

export function makeRecap(album: Album): Journey {
  const all: Point[] = [],
    pool: Clip[] = []
  album.months.forEach((m, i) => {
    const points = track(m)
    all.push(...points)
    pool.push(...candidates(m, i, points))
  })
  if (!pool.length) throw Error('empty')
  const selected = select(pool)
  const frames = selected.map(({ points, detail }) => {
    const f = view(points)
    return detail ? f : { ...f, width: Math.max(f.width, 18) }
  })
  const overview = view(all)
  const lead = frames.map((f, i) => Math.min(2.35, leadTime(frames[i - 1], f) * 0.84))
  const out = Math.min(2.4, leadTime(frames.at(-1), overview))
  const cost = selected.map((c) =>
    c.detail ? 1.4 + Math.min(1.3, Math.sqrt(c.points.length) * 0.21) : 1,
  )
  // The last view includes all positions in the selected period, including
  // those not in the chosen close-ups. Reserve an unhurried, readable ending.
  const finish = 30 - out - 2.5
  const unit = (finish - lead.reduce((a, b) => a + b, 0)) / cost.reduce((a, b) => a + b, 0)
  let time = 0
  const shots: Shot[] = selected.map(({ points, month, detail }, i) => {
    const start = time
    time = i === selected.length - 1 ? finish : time + lead[i] + cost[i] * unit
    return {
      start,
      end: time,
      lead: lead[i],
      points,
      month,
      frame: frames[i],
      detail,
      overview: false,
      stops: weights(points, detail, month),
    }
  })
  const starts = shots.map((s) => s.start)
  const months = selected.map((c) => c.month)
  shots.push({
    start: finish,
    end: 30,
    lead: out,
    points: all,
    month: months.at(-1)!,
    frame: overview,
    detail: false,
    overview: true,
    stops: [],
  })
  return {
    recap: true,
    bounds: dateBounds(album),
    duration: 30,
    chapters: [{ start: 0, end: 30, starts, months, finish }],
    shots,
  }
}
