import { basemap, layoutLabels, lettering, vignette, nearest, projection, type MapStyle } from './atlas'
import { locate, sceneAt, type Journey, type Shot, type Point, type Frame } from './journey'
import { cameraAt, smooth } from './camera'
import { LabelSpace, type Rect } from './labelLayout'
import { monthName, pad, position, range } from './story'

type Pen = CanvasRenderingContext2D
const cream = '#f6f1e4',
  amber = '#ffbb70',
  muted = '#adbed5'
const mono = '"IBM Plex Mono",monospace'
const sans = '"Manrope Variable","PingFang TC",sans-serif'
const serif = '"Songti TC","Noto Serif TC","PMingLiU",serif'
const clamp = (t: number) => Math.max(0, Math.min(1, t))
const ease = smooth
function text(
  c: Pen,
  s: string,
  x: number,
  y: number,
  size: number,
  color = cream,
  font = mono,
  align: CanvasTextAlign = 'left',
  space = 0,
  max = 960,
) {
  c.fillStyle = color
  c.font = (font === mono ? 500 : 620) + ' ' + size + 'px ' + font
  c.textAlign = align
  c.letterSpacing = space + 'px'
  if (c.measureText(s).width > max)
    c.font = '580 ' + Math.max(23, Math.floor((size * max) / c.measureText(s).width)) + 'px ' + font
  c.fillText(s, x, y, max)
}
function dot(c: Pen, x: number, y: number, r: number, color: string, width = 0) {
  c.beginPath()
  c.arc(x, y, r, 0, 2 * Math.PI)
  if (width) {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  } else {
    c.fillStyle = color
    c.fill()
  }
}
function lamp(c: Pen, x: number, y: number, time: number, power: number) {
  c.save()
  c.globalAlpha *= power
  const wave = (time * 1.15) % 1
  const light = c.createRadialGradient(x, y, 2, x, y, 104)
  light.addColorStop(0, '#fff0be')
  light.addColorStop(0.1, '#ffc06be6')
  light.addColorStop(0.34, '#ff824657')
  light.addColorStop(1, '#ff7f3000')
  c.fillStyle = light
  c.fillRect(x - 105, y - 105, 210, 210)
  dot(c, x, y, 18 + wave * 47, 'rgba(255,203,134,' + 0.77 * (1 - wave) + ')', 2.2)
  dot(c, x, y, 19, '#ffda9e', 1.8)
  dot(c, x, y, 11, '#fffce3')
  c.restore()
}

// Use observed positions as anchors, never the geometric centre of a cluster.
function pins(c: Pen, shot: Shot, en: boolean, space: LabelSpace) {
  const { x, y } = projection(shot.frame)
  const groups: { x: number; y: number; count: number; anchor: Point }[] = []
  for (const p of shot.points) {
    const a = x(p.lon),
      b = y(p.lat)
    const nearby = groups.find((g) => Math.hypot(g.x - a, g.y - b) < 88)
    if (nearby) nearby.count++
    else if (groups.length < 240) groups.push({ x: a, y: b, count: 1, anchor: p })
  }
  const selected = groups.sort((a, b) => b.count - a.count).slice(0, 9)
  for (const g of selected) space.reserve(g, 38)
  const track = shot.points.map((p) => ({ x: x(p.lon), y: y(p.lat) }))
  c.save()
  c.letterSpacing = '0px'
  const result = selected.map((g) => {
    const name = nearest(g.anchor, en, shot.frame.width)
    const size = en ? 34 : 39
    c.font = '660 ' + size + 'px ' + sans
    const width = Math.min(315, Math.ceil(c.measureText(name).width))
    const box = name ? space.claim(name, g, width, size, true, track) : undefined
    return { anchor: g.anchor, name, box, width, size }
  })
  c.restore()
  return result
}

function path(c: Pen, shot: Shot, now: number, frame: Frame) {
  const { x, y } = projection(frame)
  const head = locate(shot, now)
  const pts = shot.points
  const end = head?.i ?? pts.length - 1
  if (end < 0) return
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.beginPath()
  for (let i = 0; i <= end; i++) {
    const p = pts[i]
    if (!i || !p.link) c.moveTo(x(p.lon), y(p.lat))
    else c.lineTo(x(p.lon), y(p.lat))
  }
  if (head?.moving) c.lineTo(x(head.head.lon), y(head.head.lat))
  const size = shot.detail ? 7 : 4
  for (const [w, color] of [
    [5, '#ffa25112'],
    [2.3, '#ffa25130'],
    [1, '#ffb469'],
    [0.36, '#ffe3ae'],
  ] as const) {
    c.strokeStyle = color
    c.lineWidth = w * size
    c.stroke()
  }
  const seen = new Set<number>()
  for (let i = end; i >= 0; i--) {
    const p = pts[i]
    const a = x(p.lon),
      b = y(p.lat)
    const cell = Math.round(a / 8) * 1000 + Math.round(b / 8)
    if (seen.has(cell)) continue
    seen.add(cell)
    if (p.stay) {
      const r = 6 + Math.min(8, Math.log2(p.stay + 1) * 0.88)
      dot(c, a, b, r, '#fca46038')
      dot(c, a, b, r, '#ffb877bc', 2.1)
      dot(c, a, b, 4.1, '#ffe1aa')
    } else if (!p.link && !pts[i + 1]?.link) {
      dot(c, a, b, 8, '#98c0ff32')
      dot(c, a, b, 4.4, '#c1ddff')
    } else if (shot.detail && (!i || !p.link || !pts[i + 1]?.link)) {
      dot(c, a, b, 11, '#132338')
      dot(c, a, b, 9, amber, 3)
    }
  }
  if (!head) return
  const { head: p, i, moving, phase } = head
  // Retain fading afterimages over sparse or compressed time. Disconnected
  // positions light up independently and never generate a connecting stroke.
  const start = shot.start + (shot.lead ?? 0)
  const life = (now - start) / (shot.end - start)
  const lit = [[x(p.lon), y(p.lat)]]
  let after = 0
  for (let j = i - 1; j >= 0 && after < 12; j--) {
    const age = (life - (0.085 + 0.8 * shot.stops[j])) * (shot.end - start)
    if (age > 0.66) break
    if (pts[j + 1]?.link) continue
    const u = pts[j]
    const key = x(u.lon),
      v = y(u.lat)
    if (lit.some(([a, b]) => Math.hypot(a - key, b - v) < 55)) continue
    lit.push([key, v])
    const strength = 0.86 * clamp(1 - age / 0.66)
    lamp(c, key, v, now, strength)
    after++
  }
  const power = !moving && pts[i + 1] && shot.detail ? 1 - 0.85 * ease((phase - 0.66) / 0.34) : 1
  lamp(c, x(p.lon), y(p.lat), now, power)
}

function area(shot: Shot, en: boolean) {
  const pts = shot.points
  if (!pts.length) return ''
  const names = new Map<string, number>()
  function add(p: Point) {
    const label = nearest(p, en, shot.frame.width)
    if (label) names.set(label, (names.get(label) ?? 0) + 1)
    return label
  }
  if (shot.detail) {
    const a = add(pts[0]),
      b = add(pts.at(-1)!)
    if (a && b && a !== b) return a + '  —  ' + b
    return a || b
  }
  // Stable area captions stay legible even for a busy month.
  for (let i = 0; i < pts.length; i += Math.ceil(pts.length / 60)) add(pts[i])
  return [...names]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([s]) => s)
    .join('  ·  ')
}
function scaleBar(c: Pen, width: number) {
  const unit = width * 0.16
  const power = 10 ** Math.floor(Math.log10(unit))
  const scale = (unit / power >= 5 ? 5 : unit / power >= 2 ? 2 : 1) * power
  const dx = (1080 * scale) / width
  c.fillStyle = muted
  c.fillRect(1010 - dx, 1527, dx, 2)
  for (const x of [1010 - dx, 1008]) c.fillRect(x, 1518, 2, 11)
  text(
    c,
    scale < 1 ? Math.round(1000 * scale) + ' m' : Math.round(scale) + ' km',
    1010,
    1507,
    24,
    muted,
    mono,
    'right',
  )
}

export function mapPainter(story: Journey, en: boolean, dayOnly: boolean, style: MapStyle) {
  const t = (zh: string, english: string) => (en ? english : zh)
  const meta = new Map<
    Shot,
    {
      name: string
      labels: ReturnType<typeof layoutLabels>
      destinations: ReturnType<typeof pins>
      obstacles: Rect[]
    }
  >()
  function info(c: Pen, shot: Shot) {
    if (!meta.has(shot)) {
      const space = new LabelSpace()
      const destinations = shot.overview && shot.frame.width > 110 ? pins(c, shot, en, space) : []
      const obstacles = space.placed.slice()
      const labels = layoutLabels(c, shot.frame, en, shot.points, style, space)
      meta.set(shot, { labels, destinations, obstacles, name: shot.overview ? '' : area(shot, en) })
    }
    return meta.get(shot)!
  }
  // Keep a single north-up texture per current shot. The extra resolution
  // is used during close follows. The moving marker is always drawn at 1:1.
  const back = document.createElement('canvas')
  let cached: Shot | undefined
  function terrain(c: Pen, shot: Shot, frame: Frame, phase: number) {
    if (phase < 1) {
      // Reproject the actual terrain all the way across the gap, without
      // interpolating two screenshots or showing a false route.
      const detail = smooth(Math.min(phase, 1 - phase) * -5 + 1)
      basemap(c, frame, style, detail)
      return
    }
    const h = shot.frame
    if (cached !== shot) {
      const scale = shot.detail ? 1.5 : 1
      back.width = 1080 * scale
      back.height = 1920 * scale
      const ctx = back.getContext('2d', { alpha: false })!
      ctx.scale(scale, scale)
      basemap(ctx, h, style)
      cached = shot
    }
    const anchor = projection(h),
      lens = projection(frame)
    const sx = lens.l / anchor.l,
      sy = lens.k / anchor.k
    c.drawImage(back, lens.x(h.lon) - 540 * sx, lens.y(h.lat) - 930 * sy, 1080 * sx, 1920 * sy)
  }
  function overlay(c: Pen, shot: Shot, now: number, frame: Frame, alpha: number) {
    if (alpha <= 0) return
    c.save()
    c.globalAlpha = alpha
    if (shot.points.length) path(c, shot, now, frame)
    const destinations = info(c, shot).destinations
    const { x, y } = projection(frame)
    if (shot.overview) {
      for (const pin of destinations) lamp(c, x(pin.anchor.lon), y(pin.anchor.lat), 0.44, 1)
      // Show the names when the camera has come to rest. The gold labels
      // and secondary place names use the same measured, reserved rectangles.
      const arrived = smooth((now - shot.start - (shot.lead || 0)) / 0.23)
      if (arrived > 0 && alpha >= 1) {
        c.globalAlpha = arrived
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.letterSpacing = '0px'
        c.lineJoin = 'round'
        for (const pin of destinations) {
          const box = pin.box
          if (!box) continue
          c.font = '660 ' + pin.size + 'px ' + sans
          c.lineWidth = 10
          c.strokeStyle = '#111c2eee'
          c.strokeText(pin.name, box.x, box.y, pin.width)
          c.fillStyle = '#ffdfaa'
          c.fillText(pin.name, box.x, box.y, pin.width)
        }
      }
    }

    c.restore()
  }
  return (canvas: HTMLCanvasElement, now: number) => {
    const c = canvas.getContext('2d', { alpha: false })!
    c.save()
    c.scale(canvas.width / 1080, canvas.height / 1920)
    const index = sceneAt(story, now),
      active = story.shots[index],
      prev = story.shots[index - 1]
    const { frame, phase } = cameraAt(story.shots, index, now)
    const departing = phase < 0.5 && !!prev
    const shot = departing ? prev : active
    const stamp = departing ? prev.end : now
    const loc = locate(shot, stamp)
    const { c: chapter, index: part } = position(story, departing ? prev.end - 0.0001 : now)
    const month = shot.month
    const density = smooth(Math.abs(phase - 0.5) * 2.4 - 0.2)
    terrain(c, active, frame, phase)
    const layout = info(c, shot)
    const stable = shot.overview ? smooth((now - shot.start - (shot.lead || 0)) / 0.23) : density
    lettering(c, frame, layout.labels, shot.overview && departing ? 0 : stable, layout.obstacles)
    if (phase < 1 && prev) overlay(c, prev, prev.end, frame, 1 - smooth((phase - 0.18) / 0.34))
    overlay(c, active, now, frame, smooth((phase - 0.52) / 0.31))
    if (!shot.points.length) {
      c.fillStyle = '#101a2dbb'
      c.fillRect(0, 0, 1080, 1920)
    }
    vignette(c)
    c.globalAlpha = density
    scaleBar(c, frame.width)
    c.globalAlpha = 1
    const hero = shot.overview
    const minutes = loc ? Math.floor(loc.head.at * month.days * 1440 + 0.00001) % 1440 : 0
    const date = monthName(month) + (loc ? '.' + pad(loc.day) : '')
    const clock = pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60)
    const timeline =
      hero && story.bounds
        ? story.bounds.from.replaceAll('-', '.') + ' — ' + story.bounds.to.replaceAll('-', '.')
        : hero
          ? dayOnly && shot.points.length
            ? monthName(month) + '.' + pad(1 + Math.floor(shot.points[0].at * month.days))
            : range(chapter.months)
          : date
    const name = info(c, shot).name
    const gap = 6,
      len = (952 - gap * (chapter.months.length - 1)) / chapter.months.length
    for (let i = 0; i < chapter.months.length; i++) {
      const left = 64 + (len + gap) * i
      c.fillStyle = hero || i < part ? '#ffbc75' : '#b9c9df48'
      c.fillRect(left, 61, len, 4)
      if (!hero && i === part) {
        c.fillStyle = amber
        c.fillRect(
          left,
          61,
          len *
            clamp(
              (now - chapter.starts[i]) /
                ((chapter.starts[i + 1] ?? chapter.finish) - chapter.starts[i]),
            ),
          4,
        )
      }
    }
    c.globalAlpha = smooth((Math.abs(phase - 0.5) - 0.02) * 4.4)
    text(c, timeline, 61, 170, hero ? 55 : 72, cream, mono, 'left', -2)
    if (loc && (shot.detail || dayOnly || shot.points.length < 18))
      text(c, clock, 1016, 168, 52, amber, mono, 'right')
    text(
      c,
      hero
        ? 'JOURNEY   /   OVERVIEW'
        : story.recap
          ? 'RECAP   /   ' + pad(part + 1) + ' – ' + pad(chapter.months.length)
          : shot.detail
            ? 'IN MOTION'
            : 'RECORDED PLACES',
      65,
      232,
      25,
      muted,
      mono,
      'left',
      4,
    )
    text(c, 'N  ↑', 1012, 234, 28, muted, mono, 'right')
    const heading = !shot.points.length
      ? t('這個月沒有定位紀錄', 'No positions recorded')
      : hero
        ? dayOnly
          ? t('當日足跡', 'Day in review')
          : t('旅程全覽', 'Journey overview')
        : name || t('沿途足跡', 'Recorded places')
    const note = hero
      ? t('定位與停留紀錄', 'Recorded positions and stops')
      : name
        ? t('鄰近地區', 'NEARBY AREAS')
        : t('定位紀錄', 'RECORDED POSITIONS')
    if (shot.points.length) text(c, note, 66, 1580, 30, amber, en ? mono : sans, 'left', en ? 3 : 4)
    text(c, heading, 62, 1690, en ? 65 : 78, cream, en ? sans : serif, 'left', en ? -2 : 2, 950)
    c.globalAlpha = 1
    c.fillStyle = '#afbdd260'
    c.fillRect(65, 1724, 950, 1.5)
    text(c, 'Routeprint', 65, 1779, 36, cream, sans, 'left', -1.3)
    text(c, 'TIMELINE    /    MAP', 1015, 1776, 26, muted, mono, 'right', 2)
    text(
      c,
      '© OpenStreetMap contributors · https://www.openstreetmap.org/copyright · Natural Earth',
      65,
      1813,
      22,
      '#bbc7d9',
      sans,
      'left',
      0,
      953,
    )
    if (style === 'full') {
      text(
        c,
        'EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH',
        65,
        1841,
        22,
        '#bbc7d9',
        sans,
      )
      text(c, '(Contains modified Copernicus Sentinel data 2016 & 2017)', 65, 1869, 22, '#bbc7d9', sans)
      text(
        c,
        'Tinted · CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/',
        65,
        1897,
        22,
        '#bbc7d9',
        sans,
      )
    }
    c.restore()
  }
}
