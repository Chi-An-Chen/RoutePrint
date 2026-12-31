import { texture } from './grain'
import { resolveInk, type PrintInk } from './ink.ts'
import { mins, type Point, type Trip, type Mode, type Place } from './trip.ts'
import { hasMap, type Layers } from './layers.ts'
import { junctions, schematic } from './geometry.ts'
import dataset from './data/map.json'

type Pen = CanvasRenderingContext2D
type Path = Point[]
type Box = { x: number; y: number; w: number; h: number }
type Job = { t: Trip; mode: Mode; ink: number; custom?: string; layers: Layers; note: string }
const mono = '"IBM Plex Mono", monospace'
const display = '"Manrope Variable", sans-serif'
const chinese = '"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif'
const serif = '"Songti TC","Songti SC","Noto Serif TC","PMingLiU",serif'
const defaultData = dataset as {
  roads: { p: Path; k: string; n: string }[]
  parks: Path[]
  water: Path[]
  buildings: Path[]
}
const xy = (p: Place): Point => p.pin ?? [p.lon, p.lat]
function paperName(place: Place) {
  const letters = Array.from(place.name)
  if (letters.length <= 13) return place.name
  return letters.slice(0, 7).join('') + '…' + letters.slice(-5).join('')
}
const vlen = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
const overlaps = (a: Box, b: Box) =>
  Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y)
const roadClass = (k: string) =>
  /^(trunk|primary)/.test(k)
    ? 4
    : /^(secondary|tertiary)/.test(k)
      ? 3
      : /^(residential|unclassified|living_street)/.test(k)
        ? 2
        : /^(service|pedestrian|road)/.test(k)
          ? 1
          : 0
function addPath(path: Path2D, pts: Path, close = false) {
  path.moveTo(...pts[0])
  for (let i = 1; i < pts.length; i++) path.lineTo(...pts[i])
  if (close) path.closePath()
}
function line(c: Pen, pts: Path, w: number, color: string, alpha = 1, dashes: number[] = []) {
  const path = new Path2D()
  addPath(path, pts)
  c.save()
  c.setLineDash(dashes)
  c.lineWidth = w
  c.strokeStyle = color
  c.globalAlpha = alpha
  c.stroke(path)
  c.restore()
}
function dot(c: Pen, p: Point, r: number, fill: string) {
  c.beginPath()
  c.arc(p[0], p[1], r, 0, 2 * Math.PI)
  c.fillStyle = fill
  c.fill()
}
function type(
  c: Pen,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  font = mono,
  weight = 500,
  align: CanvasTextAlign = 'left',
  tracking = 0,
  maxWidth?: number,
) {
  c.save()
  c.font = weight + ' ' + size + 'px ' + font
  c.textAlign = align
  c.fillStyle = color
  c.letterSpacing = tracking + 'px'
  if (maxWidth && c.measureText(text).width > maxWidth) {
    size *= maxWidth / c.measureText(text).width
    c.font = weight + ' ' + size + 'px ' + font
  }
  c.fillText(text, x, y)
  c.restore()
}
function bounds(pts: Path) {
  const x = pts.map((p) => p[0]),
    y = pts.map((p) => p[1])
  const x0 = Math.min(...x),
    y0 = Math.min(...y)
  return { x: x0, y: y0, w: Math.max(...x) - x0, h: Math.max(...y) - y0 }
}
function frame(t: Trip, reverse: boolean, geometry: boolean) {
  const geom = [...t.direct.p, ...t.walk.p]
  const b = bounds(geom)
  const x = b.x + b.w / 2,
    y = b.y + b.h / 2
  const mx = Math.cos((y * Math.PI) / 180) * 111320,
    my = 110780
  const rel = ([lon, lat]: Point): Point => [(lon - x) * mx, (y - lat) * my]
  const max = Math.max(...geom.map((p) => Math.hypot(...rel(p))))
  const scale = geometry
    ? Math.min(752 / (b.w * mx), 712 / (b.h * my))
    : reverse
      ? Math.min(735 / (b.w * mx), 590 / (b.h * my))
      : 306 / max
  const center: Point = [540, geometry ? 627 : reverse ? 552 : 655]
  const project = (p: Point): Point => {
    const [dx, dy] = rel(p)
    return [center[0] + scale * dx, center[1] + scale * dy]
  }
  return { x, y, scale, project, center }
}
type View = ReturnType<typeof frame>
function mapPaths(v: View, data: typeof defaultData) {
  const roads = [0, 1, 2, 3, 4].map(() => new Path2D())
  const labels: { name: string; p: Path; k: number }[] = []
  const box = { x: -20, y: 55, w: 1120, h: 1050 }
  function collect(polys: Path[]) {
    const all = new Path2D()
    for (const poly of polys) {
      const pts = poly.map(v.project)
      if (overlaps(bounds(pts), box)) addPath(all, pts, true)
    }
    return all
  }
  for (const r of data.roads) {
    const pts = r.p.map(v.project)
    if (!overlaps(bounds(pts), box)) continue
    const k = roadClass(r.k)
    addPath(roads[k], pts)
    if (r.n) labels.push({ name: r.n, p: pts, k })
  }
  return {
    roads,
    labels: labels.sort((a, b) => b.k - a.k),
    parks: collect(data.parks),
    water: collect(data.water),
    buildings: collect(data.buildings),
  }
}
// Cache only the current projection; switching inks or holding for streets
// reuses the very same geography.
let cache: { key: string; data: typeof defaultData; paths: ReturnType<typeof mapPaths> } | undefined
function backdrop(
  c: Pen,
  v: View,
  reverse: boolean,
  layers: Layers,
  ink: PrintInk,
  data: typeof defaultData = defaultData,
  geometry = false,
) {
  if (!hasMap(layers)) return []
  const detailed = layers.streets
  const key = [v.x, v.y, v.scale, v.center[1]].join(',')
  if (!cache || cache.key !== key || cache.data !== data) cache = { key, data, paths: mapPaths(v, data) }
  const { roads, parks, water, buildings, labels } = cache.paths
  c.save()
  c.fillStyle = ink.line
  c.strokeStyle = c.fillStyle
  c.globalAlpha = geometry ? 0 : reverse ? 0.04 : 0.036
  c.fillRect(0, 0, 1080, 1350)
  c.globalAlpha = geometry ? 0.052 : detailed ? 0.16 : reverse ? 0.065 : 0.06
  if (layers.buildings) c.fill(buildings)
  c.globalAlpha = geometry ? 0.1 : detailed ? 0.3 : 0.19
  if (layers.terrain) c.fill(parks)
  c.globalAlpha = 0.38
  if (layers.terrain) c.fill(water)
  const widths = reverse ? [0.85, 1.45, 2.25, 3.25, 5] : [1.1, 1.75, 2.65, 4.65, 6.5]
  if (layers.roads)
    roads.forEach((p, i) => {
      if (i >= 2) {
        c.save()
        c.globalAlpha = 0.8
        c.lineWidth = widths[i] + 3
        c.strokeStyle = ink.bg
        c.stroke(p)
        c.restore()
      }
      c.globalAlpha = [0.2, 0.34, 0.46, 0.55, 0.62][i] * (geometry ? 0.43 : reverse ? 0.75 : 1)
      c.lineWidth = widths[i]
      c.stroke(p)
    })
  c.restore()
  return labels
}
function blockedByLine(pts: Path, b: Box) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      d = pts[i]
    const n = Math.ceil(vlen(a, d) / 9)
    for (let j = 0; j <= n; j++) {
      const x = a[0] + ((d[0] - a[0]) * j) / n,
        y = a[1] + ((d[1] - a[1]) * j) / n
      if (x > b.x - 10 && x < b.x + b.w + 10 && y > b.y - 10 && y < b.y + b.h + 10) return true
    }
  }
  return false
}
function annotations(
  c: Pen,
  v: View,
  t: Trip,
  fg: string,
  bg: string,
  route: Path,
  reverse: boolean,
  layers: Layers,
  labels: ReturnType<typeof mapPaths>['labels'],
  direct?: Path,
  geometry = false,
) {
  const pins = [t.from, t.to, ...(t.via ? [t.via] : [])].map((p) => ({ p, at: v.project(xy(p)) }))
  const taken: Box[] = pins.map(({ at: [x, y] }) => ({ x: x - 30, y: y - 30, w: 60, h: 60 }))
  const base = t.via ? (direct ?? t.direct.p.map(v.project)) : []
  if (!reverse && !geometry && layers.text)
    taken.push({ x: 898, y: 225, w: 130, h: 150 }, { x: 54, y: 985, w: 180, h: 94 })
  const fits = (box: Box) =>
    box.x > 65 &&
    box.x + box.w < 1015 &&
    box.y > (geometry ? 192 : reverse ? 116 : 226) &&
    box.y + box.h < (geometry ? 1062 : reverse ? 970 : 1096) &&
    !taken.some((b) => overlaps(b, box)) &&
    !blockedByLine(route, box) &&
    !blockedByLine(base, box)
  if (layers.places)
    for (const {
      p,
      at: [x, y],
    } of pins) {
      const name = p.id === 'moca' ? '當代藝術館' : paperName(p)
      const w = name.length * 33 + 24,
        h = 53
      const offsets: Point[] = [
        [37, -h / 2],
        [-w - 37, -h / 2],
        [-w / 2, -h - 36],
        [-w / 2, 36],
        [31, 25],
        [-w - 31, 25],
        [31, -h - 25],
        [-w - 31, -h - 25],
      ]
      if (x < 510) [offsets[0], offsets[1]] = [offsets[1], offsets[0]]
      // Prefer adjacent labels. In tight hairpins, search outwards with a leader.
      const check = ([dx, dy]: Point) => ({ x: Math.round(x + dx), y: Math.round(y + dy), w, h })
      let r = offsets.map(check).find(fits)
      if (!r) {
        search: for (let d = 44; d <= 470; d += 16) {
          for (let i = 0; i < 24; i++) {
            const a = (i * Math.PI) / 12
            const candidate = check([
              Math.cos(a) * (d + w / 2) - w / 2,
              Math.sin(a) * (d + h / 2) - h / 2,
            ])
            if (!fits(candidate)) continue
            r = candidate
            const leader: Point[] = [
              [x, y],
              [r.x + w / 2, r.y + h / 2],
            ]
            line(c, leader, 5, bg, 0.84)
            line(c, leader, 1.8, fg)
            break search
          }
        }
      }
      if (!r) continue
      taken.push(r)
      c.save()
      c.font = '700 32px ' + chinese
      c.letterSpacing = '1px'
      c.fillStyle = fg
      c.lineWidth = 13
      c.strokeStyle = bg
      c.textAlign = 'center'
      c.strokeText(name, r.x + w / 2, r.y + 38)
      c.fillText(name, r.x + w / 2, r.y + 38)
      c.restore()
    }
  if (layers.streets) {
    const used = new Set<string>()
    for (const road of labels) {
      if (!road.name || used.has(road.name) || road.name.length > 10 || road.k === 0) continue
      const w = 23 * road.name.length + 16,
        h = 38
      for (let i = 1; i < road.p.length; i++) {
        const a = road.p[i - 1],
          p = road.p[i]
        const vertical = Math.abs(a[1] - p[1]) > Math.abs(a[0] - p[0])
        const x = (a[0] + p[0]) / 2,
          y = (a[1] + p[1]) / 2
        if (!geometry && !reverse && Math.hypot(x - 540, y - 655) > 403 - w * 0.45) continue
        const bw = vertical ? h : w,
          bh = vertical ? w : h
        const box = { x: x - bw / 2, y: y - bh / 2, w: bw, h: bh }
        if (!fits(box) || box.x < 68 || box.x + bw > 1012) continue
        c.save()
        c.fillStyle = bg
        c.globalAlpha = 0.95
        c.fillRect(box.x, box.y, bw, bh)
        if (vertical)
          Array.from(road.name).forEach((l, index) =>
            type(c, l, x, box.y + 27 + index * 23, 22, fg, chinese, 600, 'center'),
          )
        else type(c, road.name, x, y + 8, 22, fg, chinese, 600, 'center')
        c.restore()
        used.add(road.name)
        taken.push({ x: box.x - 12, y: box.y - 12, w: bw + 24, h: bh + 24 })
        break
      }
      if (used.size >= (geometry ? 12 : 18)) break
    }
  }
}
function compass(c: Pen, x: number, y: number, ink: string) {
  type(c, 'N', x, y - 44, 24, ink, mono, 500, 'center')
  c.beginPath()
  c.moveTo(x, y - 30)
  c.lineTo(x - 15, y + 23)
  c.lineTo(x, y + 12)
  c.lineTo(x + 15, y + 23)
  c.closePath()
  c.strokeStyle = ink
  c.lineWidth = 2.6
  c.stroke()
  c.beginPath()
  c.moveTo(x, y - 30)
  c.lineTo(x, y + 12)
  c.lineTo(x - 15, y + 23)
  c.fillStyle = ink
  c.fill()
}
function map(c: Pen, v: View, j: Job, reverse: boolean, ink: PrintInk) {
  const { t, layers } = j
  const { fg, bg } = ink
  const route = t.walk.p.map(v.project),
    direct = t.direct.p.map(v.project)
  const color = ink.line
  c.save()
  c.beginPath()
  if (reverse) c.rect(65, 112, 950, 876)
  else c.arc(540, 655, 419, 0, Math.PI * 2)
  c.clip()
  const labels = backdrop(c, v, reverse, layers, ink, t.map)
  c.save()
  for (const loop of t.loops) {
    const poly = new Path2D()
    addPath(poly, loop.map(v.project), true)
    c.fillStyle = color
    c.globalAlpha = reverse ? 0.2 : 0.23
    c.fill(poly)
  }
  c.restore()
  if (t.via) {
    line(c, direct, 10, bg, 0.84)
    line(c, direct, 5, color, 0.97, [9, 10])
  }
  line(c, route, 22, bg, 0.96)
  line(c, route, reverse ? 11 : 14, color)
  if (reverse) {
    const last: Path = []
    for (const i of t.walk.ticks) {
      if (!route[i - 1] || !route[i + 1] || last.some((p) => vlen(p, route[i]) < 18)) continue
      const [x, y] = route[i]
      const a =
        Math.atan2(route[i + 1][1] - route[i - 1][1], route[i + 1][0] - route[i - 1][0]) + Math.PI / 2
      const size = last.length % 5 === 0 ? 21 : 13
      const dx = size * Math.cos(a),
        dy = size * Math.sin(a)
      line(
        c,
        [
          [x - dx, y - dy],
          [x + dx, y + dy],
        ],
        5,
        color,
      )
      last.push(route[i])
    }
  }
  c.restore()
  annotations(c, v, t, fg, bg, route, reverse, layers, labels)
  const a = route[0],
    b = route[route.length - 1]
  dot(c, a, 25, bg)
  dot(c, a, 19, color)
  dot(c, a, 10, bg)
  dot(c, b, 26, bg)
  dot(c, b, 20, color)
  if (t.via) {
    const via = v.project(xy(t.via))
    dot(c, via, 22, bg)
    dot(c, via, 16, color)
    dot(c, via, 6, bg)
  }
  if (!reverse && layers.text) {
    compass(c, 968, 321, fg)
    const step = [10, 20, 25, 50, 100, 200, 400].filter((n) => n * v.scale < 151).at(-1) ?? 10
    const dx = step * v.scale
    line(
      c,
      [
        [70, 1039],
        [70, 1050],
        [70 + dx, 1050],
        [70 + dx, 1039],
      ],
      3,
      fg,
    )
    type(c, step + ' m', 70, 1032, 22, fg)
  }
}
function city(c: Pen, fg: string, x: number, y: number, size: number) {
  type(c, 'TAIPEI', x, y, size, fg, display, 800, 'left', -size * 0.04)
}
function footer(c: Pen, t: Trip, fg: string, accent: string, note: string) {
  const start = paperName(t.from),
    finish = paperName(t.to)
  const nameSize = start.length + finish.length > 9 ? 44 : 57
  c.save()
  c.font = '700 ' + nameSize + 'px ' + chinese
  c.letterSpacing = '2px'
  const textlen = c.measureText(start).width + c.measureText(finish).width
  const size = Math.min(nameSize, Math.floor((nameSize * 618) / textlen))
  c.font = '700 ' + size + 'px ' + chinese
  const end = c.measureText(start).width + 86
  c.restore()
  const y = 1174
  type(c, start, 65, y, size, fg, chinese, 700, 'left', 2)
  const ay = y - size * 0.36
  line(
    c,
    [
      [end, ay],
      [end + 63, ay],
      [end + 47, ay - 16],
    ],
    4,
    accent,
  )
  line(
    c,
    [
      [end + 63, ay],
      [end + 47, ay + 16],
    ],
    4,
    accent,
  )
  type(c, finish, end + 85, y, size, fg, chinese, 700, 'left', 2)
  type(
    c,
    note || [t.from.en, t.to.en].join('  /  ').toUpperCase(),
    68,
    1232,
    note ? 30 : 26,
    fg,
    note ? chinese : mono,
    500,
    'left',
    note ? 1 : 2,
    670,
  )
  type(
    c,
    t.walk.m >= 1000 ? (t.walk.m / 1000).toFixed(2) + ' KM' : t.walk.m + ' M',
    1011,
    1167,
    39,
    fg,
    mono,
    500,
    'right',
    0,
  )
  type(c, 'WALK   ~' + mins(t.walk.s) + ' MIN', 1011, 1228, 25, fg, mono, 500, 'right', 0.2)
  // Leave room below the rule for the city dataset notice on self-hosted prints.
  const rule = civicSources(t).length ? 1254 : 1271
  line(
    c,
    [
      [68, rule],
      [1012, rule],
    ],
    1.6,
    fg,
    0.57,
  )
  credit(c, fg, true, t)
}
// Geometry uses a single ink and an accent for the optional stop.
// Rounding is limited by the two neighbouring edges at each bend.
function transitLine(c: Pen, pts: Path, width: number, hue: string, alpha = 1, dashed = false) {
  c.save()
  c.globalAlpha = alpha
  c.strokeStyle = hue
  c.lineWidth = width
  if (dashed) c.setLineDash([11, 17])
  c.beginPath()
  c.moveTo(...pts[0])
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1],
      p = pts[i],
      b = pts[i + 1]
    const radius = Math.min(25, vlen(p, a) * 0.3, vlen(p, b) * 0.3)
    const cos =
      ((a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])) / (vlen(a, p) * vlen(b, p) || 1)
    if (cos > 0 || cos < -0.999 || !radius) c.lineTo(...p)
    else c.arcTo(...p, ...b, radius)
  }
  c.lineTo(...pts[pts.length - 1])
  c.stroke()
  c.restore()
}
function glyph(
  c: Pen,
  mark: 'start' | 'via' | 'end',
  p: Point,
  r: number,
  fg: string,
  bg: string,
  accent: string,
) {
  c.save()
  c.translate(...p)
  c.lineJoin = 'round'
  c.lineWidth = r * 0.275
  c.strokeStyle = mark === 'via' ? accent : fg
  c.fillStyle = bg
  c.beginPath()
  if (mark === 'start') c.arc(0, 0, r, 0, Math.PI * 2)
  else if (mark === 'end') c.rect(-0.89 * r, -0.89 * r, 1.78 * r, 1.78 * r)
  else {
    c.moveTo(0, -1.2 * r)
    c.lineTo(r * 1.13, r * 0.82)
    c.lineTo(-r * 1.13, r * 0.82)
    c.closePath()
  }
  c.fill()
  c.stroke()
  c.restore()
}
function geometry(c: Pen, v: View, j: Job, ink: PrintInk) {
  const { t, layers, note } = j
  const { fg, bg, accent, line: color, label: labelInk } = ink
  const printed = hasMap(layers)
  const source = t.walk.p.map(v.project),
    direct = t.direct.p.map(v.project)
  const via = t.via ? v.project(xy(t.via)) : null
  const { route, base } = printed ? { route: source, base: direct } : schematic(source, direct, via)
  const stops = [source[0], source[source.length - 1]]
  if (via) stops.push(via)
  const ticks = junctions(source, t.walk.ticks, route, stops)
  // Leave room for the itinerary key and the small imprint at the foot.
  c.save()
  c.beginPath()
  c.rect(68, 188, 944, 885)
  c.clip()
  const labels = backdrop(c, v, false, layers, ink, t.map, true)
  if (via) transitLine(c, base, 6, fg, 0.62, true)
  transitLine(c, route, 32, bg)
  transitLine(c, route, 20, color)
  for (const point of ticks) {
    dot(c, point, 13, color)
    dot(c, point, 6, bg)
  }
  c.restore()
  annotations(c, v, t, labelInk, bg, route, false, layers, labels, base, true)
  glyph(c, 'start', stops[0], 30, labelInk, bg, accent)
  glyph(c, 'end', stops[1], 30, labelInk, bg, accent)
  if (via) glyph(c, 'via', via, 30, labelInk, bg, accent)
  if (layers.text) {
    type(c, '台 北', 75, 119, 46, labelInk, serif, 500, 'left', 4)
    type(c, 'TAIPEI', 77, 158, 19, labelInk, display, 700, 'left', 6)
    type(c, 'TAIWAN', 1006, 104, 20, labelInk, display, 700, 'right', 5)
    type(
      c,
      v.y.toFixed(3) + '° N   ' + v.x.toFixed(3) + '° E',
      1004,
      150,
      20,
      fg,
      mono,
      500,
      'right',
      0.6,
    )
    const items = [t.from, ...(t.via ? [t.via] : []), t.to].map((p) => ({ name: paperName(p) }))
    const unit = Math.min(
      37,
      Math.floor((t.provider ? 747 : 790) / items.reduce((s, p) => s + p.name.length, 0)),
    )
    const widths = items.map((p) => p.name.length * (unit + 1) + 48)
    const gap = 41
    let x = 540 - (widths.reduce((a, b) => a + b, 0) + (items.length - 1) * gap) / 2
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      glyph(
        c,
        i === 0 ? 'start' : i === items.length - 1 ? 'end' : 'via',
        [x + 14, 1120],
        12,
        labelInk,
        bg,
        accent,
      )
      type(c, item.name, x + 44, 1120 + 0.35 * unit, unit, labelInk, serif, 500, 'left', 1)
      x += widths[i] + gap
    }
    type(
      c,
      note || 'WALK   ' + t.walk.m + ' M     /     ~' + mins(t.walk.s) + ' MIN',
      540,
      1199,
      note ? 31 : 24,
      fg,
      note ? serif : mono,
      500,
      'center',
      note ? 3 : 2,
      910,
    )
    if (note)
      type(
        c,
        t.walk.m + ' M   /   ~' + mins(t.walk.s) + ' MIN',
        540,
        1250,
        21,
        fg,
        mono,
        500,
        'center',
        1,
      )
  }
  credit(c, labelInk, layers.text, t)
}

function civicSources(t: Trip) {
  const sources = new Set([t.from.source, t.via?.source, t.to.source])
  return [
    sources.has('address') ? '臺北市民政局・門牌位置' : null,
    sources.has('mrt') ? '臺北捷運・出入口' : null,
    sources.has('park') ? '臺北市公園處・公園' : null,
  ].filter(Boolean)
}
function credit(c: Pen, fg: string, showMark: boolean, t: Trip) {
  const civic = civicSources(t)
  if (civic.length)
    type(
      c,
      '2026 ' + civic.join(' / ') + ' · 政府資料開放授權 1.0 · https://data.gov.tw/license',
      540,
      1282,
      16,
      fg,
      chinese,
      500,
      'center',
      0,
      960,
    )
  const notices = [
    civic.length && 'https://github.com/Chi-An-Chen/Routeprint-public/blob/main/repro/CIVIC.md',
    t.provider === 'geoapify' && 'Powered by Geoapify · https://www.geoapify.com',
  ].filter(Boolean)
  if (notices.length) type(c, notices.join(' · '), 540, 1335, 16, fg, display, 500, 'center', 0, 960)
  if (showMark) type(c, 'Routeprint', 67, 1311, 23, fg, display, 800, 'left', -0.5)
  type(
    c,
    '© OpenStreetMap contributors · https://www.openstreetmap.org/copyright',
    showMark ? 1013 : 540,
    1311,
    19,
    fg,
    display,
    500,
    showMark ? 'right' : 'center',
    0,
    790,
  )
}

export function draw(canvas: HTMLCanvasElement, job: Job) {
  const { t, mode, ink, note } = job,
    reverse = mode === 'rhythm'
  const v = frame(t, reverse, mode === 'geometry')
  const c = canvas.getContext('2d', { alpha: false })!
  const palette = resolveInk(ink, job.custom, reverse)
  const { bg, fg } = palette
  c.save()
  c.scale(canvas.width / 1080, canvas.height / 1350)
  c.lineCap = c.lineJoin = 'round'
  c.fillStyle = bg
  c.fillRect(0, 0, 1080, 1350)
  // Custom print colors remain sampleable. Grain belongs beneath those strokes.
  if (palette.custom && !reverse) texture(c, mode === 'geometry' ? 0.026 : 0.044)
  if (mode === 'geometry') {
    geometry(c, v, job, palette)
    if (!palette.custom) texture(c, 0.026)
    c.restore()
    return
  }
  if (job.layers.text && !reverse) {
    city(c, fg, 60, 167, 161)
    type(c, '台 北', 1011, 98, 56, fg, chinese, 720, 'right', 3)
    type(
      c,
      v.y.toFixed(3) + '° N  ' + v.x.toFixed(3) + '° E',
      1012,
      164,
      23,
      fg,
      mono,
      500,
      'right',
      0.4,
    )
    line(
      c,
      [
        [68, 205],
        [1012, 205],
      ],
      2.2,
      fg,
    )
  } else if (job.layers.text) {
    type(c, 'TAIPEI   /   台北', 66, 75, 31, fg, display + ',' + chinese, 720, 'left', 2)
    type(c, v.y.toFixed(3) + '° N  ' + v.x.toFixed(3) + '° E', 1012, 74, 24, fg, mono, 500, 'right', 1)
    line(
      c,
      [
        [65, 112],
        [1015, 112],
        [1015, 988],
        [65, 988],
        [65, 112],
      ],
      2,
      fg,
      0.85,
    )
    type(c, 'STREET RHYTHM', 66, 1057, 29, fg, mono, 500, 'left', 4)
    type(c, 'N', 974, 1057, 27, fg, mono, 500, 'right')
    line(
      c,
      [
        [1001, 1057],
        [1001, 1035],
        [992, 1045],
      ],
      2.4,
      fg,
    )
    line(
      c,
      [
        [1001, 1035],
        [1010, 1045],
      ],
      2.4,
      fg,
    )
  }
  map(c, v, job, reverse, palette)
  if (job.layers.text) {
    line(
      c,
      [
        [68, 1100],
        [1012, 1100],
      ],
      2.2,
      fg,
    )
    footer(c, t, fg, palette.custom ? fg : palette.line, note)
  } else credit(c, fg, false, t)
  if (!palette.custom) texture(c)
  c.restore()
}
