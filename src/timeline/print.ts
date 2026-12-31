import type { Month } from './model'
import { position, range, pad, monthName, type Story } from './story'
import { texture } from '../grain'

type Pen = CanvasRenderingContext2D
type Slot = { x: number; y: number; r: number }
const blue = '#2048bd',
  red = '#ce4526',
  black = '#252421',
  grey = '#65645c',
  paper = '#f7f5ec'
const mono = '"IBM Plex Mono",monospace',
  sans = '"Manrope Variable",sans-serif'
const serif = '"Songti TC","Songti SC","Noto Serif TC","PMingLiU",serif'
const tau = Math.PI * 2
const clamp = (p: number) => Math.min(1, Math.max(0, p))
function ease(n: number) {
  const p = clamp(n)
  return p * p * (3 - 2 * p)
}
function blend(a: Slot, b: Slot, p: number) {
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, r: a.r + (b.r - a.r) * p }
}
function text(
  c: Pen,
  t: string,
  x: number,
  y: number,
  size: number,
  ink = black,
  font = mono,
  weight = 500,
  align: CanvasTextAlign = 'left',
  track = 0,
) {
  c.font = weight + ' ' + size + 'px ' + font
  c.letterSpacing = track + 'px'
  c.textAlign = align
  c.fillStyle = ink
  c.fillText(t, x, y)
}
function line(c: Pen, x: number, y: number, a: number, b: number, col: string, w: number) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(a, b)
  c.strokeStyle = col
  c.lineWidth = w
  c.stroke()
}
function circle(c: Pen, x: number, y: number, r: number, col: string, w = 0) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  if (w) {
    c.lineWidth = w
    c.strokeStyle = col
    c.stroke()
  } else {
    c.fillStyle = col
    c.fill()
  }
}
function spoke(c: Pen, a: number, inner: number, outer: number, col: string, w: number) {
  const x = Math.sin(a),
    y = -Math.cos(a)
  line(c, x * inner, y * inner, x * outer, y * outer, col, w)
}

// Each sector is a local calendar day. The eight bars within it correspond
// to three-hour intervals. Only hours covered by the export have ink.
function impression(c: Pen, m: Month, p: number, hero: boolean) {
  c.lineCap = 'butt'
  if (!m.count) {
    circle(c, 0, 0, 83, '#24231f36', 0.65)
    text(c, '—', 0, 4, 11, grey, mono, 500, 'center')
    return
  }
  const days = m.days
  circle(c, 0, 0, 66.7, '#2543a13b', 0.42)
  for (let d = 0; d < days; d++) {
    const theta = (tau * d) / days
    spoke(c, theta, 66.8, 71, '#24231f78', 0.6)
    const dayInk = m.hours.slice(d * 24, (d + 1) * 24)
    const load = dayInk.reduce((s, v) => s + v, 0)
    if (!load) continue
    const reach = 72 + Math.min(21, Math.log2(load + 1) * 3.6)
    for (let i = 0; i < 8; i++) {
      const h = i * 3
      const value = dayInk[h] + dayInk[h + 1] + dayInk[h + 2]
      const portion = (d + (i + 1) / 9) / days
      const f = ease((p - portion) * 18 + 1)
      if (f === 0) continue
      const angle = portion * tau
      const e = 69 + f * (reach - 69 + Math.min(9, Math.sqrt(value) * 1.9))
      if (value < 0.6) {
        spoke(c, angle, 69, 69 + (e - 69) * 0.5, value === 0 ? '#2443ae16' : '#2443ae59', 0.7)
      } else {
        spoke(c, angle, 68.8, e, value > 3 ? blue : '#2048bdb0', value > 3 ? 1.89 : 1.33)
      }
    }
  }
  // Do not join movement endpoints, ambiguous times, or sparsely sampled gaps.
  const local = hero && m.zoom > 1 ? 1 - ease((p - 0.56) / 0.37) : 0
  const scale = Math.exp(Math.log(m.zoom) * local)
  const px = (x: number) => ((x - m.focus[0]) * scale + m.focus[0] * (1 - local)) * 59
  const py = (y: number) => ((y - m.focus[1]) * scale + m.focus[1] * (1 - local)) * 59
  c.save()
  c.beginPath()
  c.arc(0, 0, 64.5, 0, tau)
  c.clip()
  c.lineCap = 'round'
  // A fine curve always ends at a day on the dial. It never connects two
  // places: the heavier, straight strokes below are strictly sampled movement.
  for (const a of m.dots) {
    if (a.at > p) break
    if (!a.stay) continue
    const x = px(a.x),
      y = py(a.y)
    if (Math.hypot(x, y) > 65) continue
    const angle = a.at * tau
    const sx = 64 * Math.sin(angle),
      sy = -64 * Math.cos(angle)
    const step = hero && p < 1 ? ease((p - a.at) * 25) : 1
    const left = 1 - step
    const cx = sx * 0.48 - sy * 0.32,
      cy = sy * 0.48 + sx * 0.32
    c.beginPath()
    c.moveTo(sx, sy)
    c.quadraticCurveTo(
      sx * left + cx * step,
      sy * left + cy * step,
      sx * left * left + 2 * cx * step * left + x * step * step,
      sy * left * left + 2 * cy * step * left + y * step * step,
    )
    c.lineWidth = hero ? 0.32 : 0.62
    c.strokeStyle = step < 1 ? '#bf4628a0' : hero ? '#1740a364' : '#1740a359'
    c.stroke()
    circle(c, sx, sy, hero ? 0.7 : 1.08, blue)
  }
  let last = -1
  for (let i = 0; i < m.dots.length; i++) {
    const a = m.dots[i],
      b = m.dots[i - 1]
    if (a.at > p) break
    const x = px(a.x),
      y = py(a.y)
    if (a.link && b) line(c, px(b.x), py(b.y), x, y, '#123aabc9', hero ? 1.03 : 1.48)
    if (Math.abs(x) > 68 || Math.abs(y) > 68) continue
    const grow = hero ? 0.22 + 0.78 * ease((p - a.at) * 26) : 1
    if (!a.stay) {
      circle(c, x, y, grow * (hero ? 1.22 : 1.8), '#143da7c2')
      last = i
    }
  }
  for (const a of m.dots) {
    if (a.at > p) break
    if (!a.stay) continue
    const x = px(a.x),
      y = py(a.y)
    if (Math.abs(x) > 70 || Math.abs(y) > 70) continue
    const q = hero ? ease((p - a.at) * 18) : 1
    const r = 1.35 + Math.min(4.6, Math.log2(1 + a.stay / 15) * 0.76)
    circle(c, x, y, r * (1 + 2 * q * (1 - q)), '#d8442417')
    circle(c, x, y, r, '#c93f248c', hero ? 0.52 : 0.9)
    circle(c, x, y, hero ? 0.87 : 1.25, red)
  }
  if (hero && last >= 0 && p < 1) {
    const a = m.dots[last]
    const f = clamp((p - a.at) * 12)
    if (f < 1) {
      const x = px(a.x),
        y = py(a.y)
      circle(c, x, y, 2.3, red)
      circle(c, x, y, 3 + f * 9, 'rgba(203,64,37,' + (1 - f) + ')', 0.5)
    }
  }
  c.restore()
  if (hero && p < 1) {
    spoke(c, p * tau, 65.6, 101, red, 0.64)
    circle(c, 101 * Math.sin(p * tau), -101 * Math.cos(p * tau), 1.12, red)
  }
  // The cut at twelve o'clock registers day one on every print.
  c.fillStyle = red
  c.fillRect(-0.96, -100, 1.92, 7)
}
const grid = (n: number, i: number): Slot => {
  const cols = n <= 2 ? 1 : n <= 6 ? 2 : 3,
    rows = Math.ceil(n / cols)
  const width = 951 / cols,
    height = 1516 / rows
  const r = Math.min(0.435 * width, 0.409 * height)
  const row = Math.floor(i / cols)
  const inRow = Math.min(n - row * cols, cols)
  return { x: 540 + ((i % cols) - (inRow - 1) / 2) * width, y: 230 + (row + 0.5) * height - 19, r }
}
function rack(n: number, i: number): Slot {
  const cols = Math.min(5, n),
    rows = Math.ceil(n / cols)
  const row = Math.floor(i / cols),
    inRow = Math.min(n - row * cols, cols)
  return { x: 540 + ((i % cols) - (inRow - 1) / 2) * 186, y: 1436 + (row - (rows - 1) / 2) * 183, r: 72 }
}

function heading(c: Pen, months: Month[], en: boolean, page: number, total: number) {
  text(
    c,
    en ? 'Timeline' : '月 印',
    62,
    133,
    en ? 92 : 94,
    black,
    en ? sans : serif,
    en ? 760 : 600,
    'left',
    en ? -4 : 4,
  )
  text(c, 'MONTHLY PRINTS', 68, 183, 23, blue, mono, 500, 'left', 5)
  text(c, range(months), 1014, 135, 35, black, mono, 500, 'right', 0.4)
  text(
    c,
    pad(months.length) +
      (en ? (months.length === 1 ? ' MONTH' : ' MONTHS') : ' 個月') +
      (total > 1 ? '    /    ' + pad(page + 1) + ' – ' + pad(total) : ''),
    1014,
    182,
    23,
    grey,
    en ? mono : sans,
    520,
    'right',
    2,
  )
  line(c, 66, 213, 1014, 213, '#2b2a27ad', 1.5)
  line(c, 66, 1772, 1014, 1772, '#2b2a27ad', 1.5)
  text(c, 'Routeprint', 66, 1845, 35, black, sans, 800, 'left', -1)
  text(
    c,
    en ? 'NORTH UP   /   SCALES VARY' : '北向上   ·   各月獨立取景',
    1014,
    1843,
    22,
    grey,
    en ? mono : sans,
    500,
    'right',
    1.8,
  )
  // A small printed registration device to echo the start/via/end marks.
  circle(c, 507, 1832, 8.5, blue, 3)
  c.fillStyle = red
  c.beginPath()
  c.moveTo(540, 1821)
  c.lineTo(550, 1841)
  c.lineTo(530, 1841)
  c.fill()
  c.strokeStyle = black
  c.lineWidth = 3
  c.strokeRect(565, 1824, 16, 16)
}

export function painter(story: Story, en: boolean) {
  const cache = new Map<Month, HTMLCanvasElement>()
  let page = -1
  let background: HTMLCanvasElement | undefined
  function stamp(c: Pen, m: Month, s: Slot, p: number, hero: boolean) {
    if (!hero && s.r < 182) {
      let tile = cache.get(m)
      if (!tile) {
        tile = document.createElement('canvas')
        tile.width = tile.height = 420
        const pen = tile.getContext('2d')!
        pen.translate(210, 210)
        pen.scale(2, 2)
        impression(pen, m, 1, false)
        cache.set(m, tile)
      }
      const size = s.r * 2.1
      c.drawImage(tile, s.x - size / 2, s.y - size / 2, size, size)
    } else {
      c.save()
      c.translate(s.x, s.y)
      c.scale(s.r / 100, s.r / 100)
      impression(c, m, p, hero)
      c.restore()
    }
  }
  return (canvas: HTMLCanvasElement, time: number) => {
    const ctx = canvas.getContext('2d', { alpha: false })!
    const { chapter, c, index, progress, month } = position(story, time)
    const n = c.months.length
    if (page !== chapter || !background) {
      cache.clear()
      page = chapter
      background = document.createElement('canvas')
      background.width = 1080
      background.height = 1920
      const b = background.getContext('2d')!
      b.fillStyle = paper
      b.fillRect(0, 0, 1080, 1920)
      texture(b, 0.044, 1080, 1920)
      heading(b, c.months, en, page, story.chapters.length)
    }
    ctx.save()
    ctx.scale(canvas.width / 1080, canvas.height / 1920)
    ctx.drawImage(background, 0, 0)
    const single = n === 1
    const reveal = single ? 0.55 : 0.74
    const gather = ease((time - c.finish) / reveal)
    const intro = single ? 1 : ease(progress / 0.095)
    const settle = single ? 0 : ease((progress - 0.76) / 0.24)
    const stage = { x: 540, y: single ? 948 : 673, r: single ? 425 : 370 }
    const finished = time >= c.finish && (!single || gather === 1)
    const focus = blend(stage, rack(n, index), settle)
    const calendar = single ? Math.min(1, progress * 1.12) : clamp((progress - 0.015) / 0.675)
    for (let i = 0; i < n; i++) {
      const m = c.months[i],
        s = rack(n, i),
        final = grid(n, i)
      if (i === index && !finished) continue
      if (!finished && i > index) {
        circle(ctx, s.x, s.y, s.r * 0.89, '#22221b28', 1.1)
        text(ctx, pad(m.month), s.x, s.y + 8, 20, '#58594a85', mono, 500, 'center')
        continue
      }
      const pos = blend(s, final, gather)
      stamp(ctx, m, pos, 1, false)
      if (gather > 0) {
        ctx.globalAlpha = ease((gather - 0.45) * 2)
        text(ctx, monthName(m), pos.x, pos.y + pos.r + 28, 25, black, mono, 500, 'center', 1.6)
        ctx.globalAlpha = 1
      }
    }
    if (!finished) {
      const where = single ? blend(stage, grid(1, 0), gather) : focus
      ctx.globalAlpha = 0.18 + 0.82 * intro
      stamp(ctx, month, where, calendar, true)
      ctx.globalAlpha = intro * (1 - Math.max(settle, gather))
      if (!single) {
        text(ctx, monthName(month), 540, 1124, 53, black, mono, 500, 'center', 1)
        text(
          ctx,
          month.count
            ? en
              ? month.count + ' RECORDED DAYS'
              : month.count + ' 天有紀錄'
            : en
              ? 'NO RECORDS'
              : '無紀錄',
          540,
          1173,
          23,
          grey,
          en ? mono : sans,
          500,
          'center',
          2.3,
        )
      }
      if (gather > 0) {
        const target = grid(n, index)
        ctx.globalAlpha = ease((gather - 0.45) * 2)
        text(
          ctx,
          monthName(month),
          target.x,
          target.y + target.r + 28,
          25,
          black,
          mono,
          500,
          'center',
          1.6,
        )
      }
    }
    ctx.restore()
  }
}
