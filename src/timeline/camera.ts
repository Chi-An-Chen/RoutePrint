import { aspect, distance, locate, wrap, type Frame, type Shot } from './journey.ts'

const clamp = (x: number) => Math.max(0, Math.min(1, x))
export const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))

// Move over the map, never move a GPS marker across a gap. The path in
// (ground position, visible width) is a hyperbolic geodesic. Width peaks
// midway through a long jump and the lateral pan is slow near both ends.
export function fly(from: Frame, to: Frame, phase: number): Frame {
  if (phase <= 0) return from
  if (phase >= 1) return to
  const t = 0.5 - 0.5 * Math.cos(Math.PI * phase)
  const d = distance(from, to) * 3.65
  const a = from.width,
    b = to.width
  let width = a * Math.pow(b / a, t),
    u = t
  if (d > Math.max(a, b) * 1e-5) {
    const delta = b * b - a * a
    const start = -Math.asinh((delta + d * d) / (2 * a * d))
    const end = -Math.asinh((delta - d * d) / (2 * b * d))
    const theta = start + (end - start) * t
    width = (a * Math.cosh(start)) / Math.cosh(theta)
    u = clamp(((a / d) * Math.sinh(theta - start)) / Math.cosh(theta))
  }
  return {
    lon: wrap(from.lon + wrap(to.lon - from.lon) * u),
    lat: from.lat + (to.lat - from.lat) * u,
    width,
  }
}

// Evaluate the same shot for any seek time. A small look-ahead, softened
// by a symmetric window, gives the viewer room to see the approaching bend.
// Compress dense, disconnected areas into a wide, steady view instead of
// whipping the camera between unrelated points every frame.
export function follow(shot: Shot, now: number): Frame {
  const home = shot.frame
  if (shot.overview || !shot.points.length) return home
  const start = shot.start + (shot.lead || 0)
  const dur = shot.end - start
  const t = clamp((now - start) / dur)
  if (!shot.detail) {
    const zoom = 0.048 * smooth(t)
    return { ...home, width: home.width * (1 - zoom) }
  }
  const radius = Math.min(0.38, dur * 0.108)
  let dx = 0,
    dy = 0,
    weight = 0
  for (let i = -6; i <= 6; i++) {
    const p = locate(shot, start + t * dur + radius * (i / 6 + 0.145))!.head
    const w = 7 - Math.abs(i)
    dx += wrap(p.lon - home.lon) * w
    dy += (p.lat - home.lat) * w
    weight += w
  }
  // Avoid a blurry close-up on the low-resolution overseas overview.
  const coarse = home.width >= 96
  const ratio = (coarse ? 0.84 : 0.5) + 0.12 * (1 - smooth(t / 0.23)) + 0.085 * smooth((t - 0.81) / 0.19)
  const lat = home.lat + (0.83 * dy) / weight
  const width = home.width * ratio
  // Keep the entire viewport inside the cached north-up map.
  const edge = (d: number, max: number) => Math.min(max, Math.max(-max, d))
  const xMax = home.width / (222.64 * aspect(home.lat)) - width / (222.64 * aspect(lat))
  const yMax = (home.width - width) * 0.0076
  return {
    lon: wrap(home.lon + edge((0.83 * dx) / weight, Math.max(0, xMax))),
    lat: home.lat + edge(lat - home.lat, yMax),
    width,
  }
}

export function cameraAt(shots: Shot[], index: number, time: number) {
  const shot = shots[index],
    prev = shots[index - 1]
  const lead = shot.lead || 0
  const phase = lead && prev && time < shot.start + lead ? clamp((time - shot.start) / lead) : 1
  if (phase >= 1) return { frame: follow(shot, time), phase }
  return { frame: fly(follow(prev, prev.end), follow(shot, shot.start), phase), phase }
}
