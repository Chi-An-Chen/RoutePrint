// Workspace only. The editor and preview builds draw the same street network.
import map from './data/map.json'
import { texture } from './grain'
import { streetTrails } from './streetTrails'
import streets from './data/routes.json'

export type Scene = 'ab' | 'a' | 'b' | 'c'
type Pen = CanvasRenderingContext2D
type Frame = (time: number, links: number) => void
type XY = [number, number]
const { sin, cos, PI } = Math

function dot(c: Pen, x: number, y: number, r: number) {
  c.beginPath()
  c.arc(x, y, r, 0, 2 * PI)
  c.fill()
}

// Leave the centre calm as the editor and poster change size. All motion is
// autonomous, with no pointer, scroll or editing event driving the drawing.
function edge(x: number, y: number, w: number, h: number) {
  const a = Math.abs((2 * x) / w - 1),
    b = Math.abs((2 * y) / h - 1)
  return Math.min(1, 0.1 + 1.18 * Math.max(a * a, b * b * 0.84))
}

// The same drawn line, cobalt ink and vermilion stop as the paper poster.
// In low light, use faded ink and the warm light of shop windows.
function skyInk(dark: boolean) {
  return dark
    ? { road: '#b6b4b5', wire: '#a3acc5', ink: '#c2cdec', accent: '#ffa089' }
    : { road: '#6e6863', wire: '#676b83', ink: '#405895', accent: '#bd4026' }
}

function constellation(c: Pen, w: number, h: number, dark: boolean): Frame {
  let seed = 731
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
  const count = Math.min(260, Math.max(62, Math.round((w * h) / 6500)))
  const d = Math.min(152, Math.sqrt((w * h) / count) * 1.88)
  const points = Array.from({ length: count }, () => ({
    u: rand() * (w + 60) - 30,
    v: rand() * (h + 60) - 30,
    phase: rand() * PI * 2,
    drift: rand() * 0.115 + 0.095,
    r: rand() * 1.05 + 0.95,
    shape: rand(),
    x: 0,
    y: 0,
    fade: 0,
  }))
  const { wire: stroke, ink, accent: mark } = skyInk(dark)
  return (t) => {
    for (const p of points) {
      const q = p.phase + t * p.drift
      p.x = p.u + cos(q) * 27 + sin(0.52 * q) * 11
      p.y = p.v + sin(q * 0.92) * 21
      p.fade = edge(p.x, p.y, w, h)
    }
    c.lineWidth = 0.85
    c.strokeStyle = stroke
    for (let i = 0; i < count; i++) {
      const a = points[i]
      for (let j = 0; j < i; j++) {
        const b = points[j],
          dx = a.x - b.x,
          dy = a.y - b.y,
          dist2 = dx * dx + dy * dy
        if (dist2 > d * d) continue
        c.globalAlpha = 0.45 * (1 - dist2 / (d * d)) * Math.min(a.fade, b.fade)
        c.beginPath()
        c.moveTo(a.x, a.y)
        c.lineTo(b.x, b.y)
        c.stroke()
      }
      const highlight = a.shape > 0.85
      c.globalAlpha = (highlight ? 0.94 : 0.65) * a.fade * (0.86 + 0.14 * sin(t * 0.36 + a.phase))
      c.fillStyle = highlight ? mark : ink
      if (highlight) {
        c.save()
        c.translate(a.x, a.y)
        c.rotate(0.057 * t + a.phase)
        const r = a.r + 2.4
        c.beginPath()
        c.moveTo(0, -r)
        c.lineTo(r * 0.87, r * 0.5)
        c.lineTo(-r * 0.87, r * 0.5)
        c.fill()
        c.restore()
      } else if (a.shape < 0.12) c.fillRect(a.x - a.r, a.y - a.r, 2 * a.r, 2 * a.r)
      else dot(c, a.x, a.y, a.r)
    }
  }
}

type Trail = { pts: XY[]; s: number[]; total: number }
function trace(pts: XY[]): Trail {
  const s = [0]
  for (let i = 1; i < pts.length; i++)
    s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  return { pts, s, total: s[s.length - 1] }
}

function at({ s, pts }: Trail, d: number): XY {
  let i = 1
  while (i < s.length - 1 && s[i] < d) i++
  const a = pts[i - 1],
    b = pts[i],
    q = (d - s[i - 1]) / Math.max(0.001, s[i] - s[i - 1])
  return [a[0] + q * (b[0] - a[0]), a[1] + q * (b[1] - a[1])]
}

// The two street scenes share one projection and one cached road layer.
function streetLayer(c: Pen, w: number, h: number, dark: boolean, faint: boolean) {
  // Fit the same small OSM extract as the print. Cache the streets only once.
  const k = Math.max(w / 1770, h / 1690)
  const point = ([x, y]: number[]): XY => [
    w * 0.5 + (x - 121.519) * 100880 * k,
    h * 0.5 - (y - 25.055) * 110780 * k,
  ]
  const level = [new Path2D(), new Path2D()]
  for (const road of map.roads) {
    if (!/^(residential|tertiary|secondary|trunk|primary|unclassified|living_street)/.test(road.k))
      continue
    const path = level[/^(trunk|primary|secondary)/.test(road.k) ? 1 : 0]
    path.moveTo(...point(road.p[0]))
    for (let i = 1; i < road.p.length; i++) path.lineTo(...point(road.p[i]))
  }

  const field = document.createElement('canvas')
  field.width = c.canvas.width
  field.height = c.canvas.height
  const cached = field.getContext('2d')!
  cached.setTransform(c.getTransform())
  if (faint) texture(cached, 0.026, w, h)
  cached.strokeStyle = faint ? skyInk(dark).road : dark ? '#b6b8b5' : '#6c6861'
  for (let i = 0; i < 2; i++) {
    cached.globalAlpha = faint ? (i ? 0.285 : 0.18) : i ? 0.31 : 0.19
    cached.lineWidth = i ? 1.15 : 0.75
    cached.stroke(level[i])
  }

  return { field, point, k }
}

function nightWalk(c: Pen, w: number, h: number, dark: boolean): Frame {
  const { field, point } = streetLayer(c, w, h, dark, false)
  const routes = Object.values(streets.routes)
  // Real street polylines spread across the margins, plus a few of the walks.
  const seen = new Set<string>()
  const lines = map.roads
    .filter((r) => /^(primary|tertiary|secondary|residential)/.test(r.k))
    .map((r) => trace(r.p.map(point)))
    .filter(({ total, pts }) => {
      if (total < 92) return false
      const [x, y] = pts[Math.floor(pts.length / 2)]
      const key = Math.floor(x / 158) + ':' + Math.floor(y / 150)
      if (x < 0 || x > w || y < 0 || y > h || seen.has(key)) return false
      seen.add(key)
      return true
    })
  for (const i of [1, 8, 15, 21]) lines.push(trace(routes[i].p.map(point)))

  const amber = dark ? '#f7b877' : '#bd582d'
  return (t) => {
    c.globalAlpha = 1
    c.drawImage(field, 0, 0, w, h)
    c.fillStyle = amber
    c.strokeStyle = amber
    c.lineWidth = 1.65
    lines.forEach((trail, i) => {
      const phase = (i * 0.618 + (t * (10 + (i % 6))) / trail.total) % 1,
        len = trail.total * phase
      const [x, y] = at(trail, len)
      const fade = Math.min(1, phase * 6, (1 - phase) * 6) * edge(x, y, w, h)
      if (fade < 0.005) return
      c.globalAlpha = 0.98 * fade
      dot(c, x, y, 2.75)
      c.globalAlpha = 0.22 * fade
      dot(c, x, y, 6)
      for (let n = 1; n < 14; n++) {
        c.beginPath()
        c.moveTo(...at(trail, Math.max(0, len - (n - 1) * 3)))
        c.lineTo(...at(trail, Math.max(0, len - n * 3)))
        c.globalAlpha = fade * 0.86 * (1 - n / 14)
        c.stroke()
      }
    })
  }
}

// Only the faint, temporary links span city blocks. Each moving dot stays on
// one continuous polyline, fading out at the end before reappearing at the start.
function streetSky(c: Pen, w: number, h: number, dark: boolean): Frame {
  const { field, point, k } = streetLayer(c, w, h, dark, true)
  const reach = Math.min(164, Math.max(104, 178 * k))
  const spacing = Math.max(142, 214 * k)
  const { ink, accent, wire } = skyInk(dark)
  let seed = 5468
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
  const lights = streetTrails().flatMap((path) => {
    const pts = path.map(point)
    if (rand() < 0.5) pts.reverse()
    const trail = trace(pts)
    if (
      trail.total < 66 ||
      !pts.some(([x, y]) => x >= -reach && x <= w + reach && y >= -reach && y <= h + reach)
    )
      return []
    const n = Math.floor(trail.total / spacing + rand())
    const start = rand(),
      speed = (8 + rand() * 6) * Math.min(1, 0.58 + k * 0.58)
    return Array.from({ length: n }, (_, i) => ({
      trail,
      speed,
      offset: ((i + start) / n) * trail.total,
      hot: rand() < 0.18,
      size: 1.08 + rand() * 0.8,
      x: 0,
      y: 0,
      fade: 0,
      d: 0,
    }))
  })
  return (t, links) => {
    c.globalAlpha = 1
    c.drawImage(field, 0, 0, w, h)
    for (const p of lights) {
      p.d = (p.offset + p.speed * t) % p.trail.total
      ;[p.x, p.y] = at(p.trail, p.d)
      const ramp = Math.min(1, p.d / 17, (p.trail.total - p.d) / 17)
      p.fade = ramp * edge(p.x, p.y, w, h)
    }
    const visible = lights.filter(
      ({ x, y }) => x > -reach && x < w + reach && y > -reach && y < h + reach,
    )
    if (links > 0) {
      c.strokeStyle = wire
      c.lineWidth = 0.85
      for (let i = 0; i < visible.length; i++) {
        const a = visible[i]
        for (let j = 0; j < i; j++) {
          const b = visible[j]
          const dx = a.x - b.x,
            dy = a.y - b.y
          const falloff = 1 - (dx * dx + dy * dy) / (reach * reach)
          if (falloff <= 0) continue
          c.globalAlpha = links * 0.61 * falloff * Math.min(a.fade, b.fade)
          c.beginPath()
          c.moveTo(a.x, a.y)
          c.lineTo(b.x, b.y)
          c.stroke()
        }
      }
    }
    for (const { x, y, fade, hot, size, d, trail } of visible) {
      if (x < -36 || y < -36 || x > w + 36 || y > h + 36) continue
      const color = hot ? accent : ink
      const r = hot ? size + 0.7 : size
      if (hot || size > 1.42) {
        // Include every original corner in the short illuminated tail.
        const start = Math.max(0, d - (hot ? 35 : 18))
        const a = at(trail, start)
        const gradient = c.createLinearGradient(...a, x, y)
        gradient.addColorStop(0, color + '00')
        gradient.addColorStop(1, color)
        c.strokeStyle = gradient
        c.lineWidth = hot ? 1.6 : 1.15
        c.globalAlpha = (hot ? 0.88 : 0.55) * fade
        c.beginPath()
        c.moveTo(...a)
        for (let i = 1; i < trail.s.length && trail.s[i] < d; i++)
          if (trail.s[i] > start) c.lineTo(...trail.pts[i])
        c.lineTo(x, y)
        c.stroke()
      }
      c.fillStyle = color
      c.globalAlpha = (hot ? 0.19 : 0.11) * fade
      dot(c, x, y, r * 2.45)
      c.globalAlpha = (hot ? 1 : 0.84) * fade
      dot(c, x, y, r)
    }
  }
}

function tide(c: Pen, w: number, h: number, dark: boolean): Frame {
  // Two shallow fans with the densest curves at the edges, like marbled paper.
  const scale = Math.min(1, h / 850, w / 960)
  const paint = c.createLinearGradient(0, 0, w, h * 0.13)
  const hues = dark ? ['#bdd2ff', '#8ebdda', '#c5b8ff'] : ['#637db8', '#3c7e9e', '#8d83b1']
  paint.addColorStop(0, hues[0])
  paint.addColorStop(0.45, hues[1])
  paint.addColorStop(1, hues[2])
  const samples = Math.min(290, Math.max(100, Math.ceil(w / 6)))
  c.strokeStyle = paint
  return (t) => {
    for (let layer = 0; layer < 2; layer++) {
      const n = layer ? 12 : 23
      for (let i = 0; i < n; i++) {
        const a = i / (n - 1) - 0.5
        c.beginPath()
        for (let k = 0; k <= samples; k++) {
          const u = k / samples
          const phase = PI * (u * 2.15 - 0.35) + t * 0.17
          const y = layer
            ? h * 0.17 +
              68 * scale * sin(4.9 * u - 0.15 * t) +
              scale * a * (116 + 90 * cos(7 * u + 0.16 * t))
            : h * 0.78 +
              scale *
                (92 * sin(phase) +
                  29 * sin(phase * 1.41 - t * 0.36 + u * 2) +
                  a * (127 + 99 * cos(6 * u - 0.28 * t) + 38 * sin(11 * u + 0.22 * t + a)))
          if (k) c.lineTo(w * u, y)
          else c.moveTo(0, y)
        }
        c.lineWidth = i % 6 === 0 ? 1.05 : 0.72
        c.globalAlpha = (layer ? 0.25 : 0.48) * (0.4 + 0.6 * cos(a * PI))
        c.stroke()
      }
    }
  }
}

export function scenePainter(el: HTMLCanvasElement, scene: Scene, dark: boolean) {
  const w = el.clientWidth,
    h = el.clientHeight
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(3200000 / (w * h || 1)))
  el.width = Math.max(1, Math.round(w * ratio))
  el.height = Math.max(1, Math.round(h * ratio))
  const ctx = el.getContext('2d')!
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const painter =
    import.meta.env.MODE === 'demo'
      ? { ab: streetSky, a: constellation, b: nightWalk, c: tide }[scene]
      : streetSky
  const paint = painter(ctx, w, h, dark)
  return (time: number, links: number) => {
    ctx.clearRect(0, 0, w + 2, h + 2)
    paint(time, links)
  }
}
