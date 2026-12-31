import { satellite } from './satellite'
import { LabelSpace, type Rect } from './labelLayout'
import blocks from './data/blocks.json?raw'
import taiwan from './data/taiwan.json?raw'
import rail from './data/rail.json'
import world from './data/world.json?raw'
import { aspect, wrap, type Frame, type Point } from './journey'

export type MapStyle = 'full' | 'outline' | 'blocks'
type Pen = CanvasRenderingContext2D
type Place = { rank: number; lon: number; lat: number; zh: string; en: string }
type Line = { west: number; east: number; south: number; north: number; xy: number[]; local: boolean }
export const atlasDownload = () =>
  new Blob(
    [
      '{"attribution":"© OpenStreetMap contributors · https://www.openstreetmap.org/copyright","license":"ODbL 1.0","licenseUrl":"https://opendatacommons.org/licenses/odbl/1-0/","taiwan":',
      taiwan,
      ',"blocks":',
      blocks,
      ',"rail":',
      JSON.stringify(rail),
      '}',
    ],
    { type: 'application/json' },
  )
const features: Line[][] = Array.from({ length: 15 }, () => [])
const cities: Place[] = []
let ready = false

function index(source: string, local: boolean) {
  const { lines, places, scale } = JSON.parse(source) as {
    lines: number[][]
    places: [number, number, number, string, string][]
    scale: number
  }
  for (const [rank, x, y, zh, en] of places)
    cities.push({ rank, lon: x / scale, lat: y / scale, zh, en })
  for (const xy of lines) {
    let west = 180,
      east = -180,
      south = 90,
      north = -90
    for (let i = 1; i < xy.length; i += 2) {
      const x = (xy[i] /= scale),
        y = (xy[i + 1] /= scale)
      west = Math.min(west, x)
      east = Math.max(east, x)
      south = Math.min(south, y)
      north = Math.max(north, y)
    }
    features[xy[0]].push({ west, east, south, north, xy, local })
  }
}
function load() {
  if (ready) return
  index(world, false)
  index(taiwan, true)
  index(blocks, true)
  ready = true
}

const rad = 111.32
export function projection(frame: Frame) {
  const k = (1080 * rad) / frame.width,
    l = k * aspect(frame.lat)
  return {
    k,
    l,
    x: (lon: number) => 540 + wrap(lon - frame.lon) * l,
    y: (lat: number) => 930 + (frame.lat - lat) * k,
  }
}
const label = (p: Place, en: boolean) => (en ? p.en || p.zh : p.zh || p.en)
export function nearest(p: Point, en: boolean, width: number) {
  load()
  let place: Place | undefined,
    best = Infinity
  const cos = aspect(p.lat)
  for (const c of cities) {
    if (c.rank > 1 || Math.abs(c.lat - p.lat) > 1) continue
    const km = Math.hypot(p.lat - c.lat, cos * wrap(c.lon - p.lon)) * rad
    const score = km * (c.rank === 0 ? (width > 180 ? 0.63 : 0.96) : 1)
    if (score < best && km < (width > 80 ? 85 : 36)) {
      best = score
      place = c
    }
  }
  return place ? label(place, en) : ''
}

const colors = [
  '#6285a8',
  '#9ca6b4',
  '#7c899e',
  '#65718a',
  '#a5a1ad',
  '#406089',
  '#1a375a',
  '#202f43',
  '#2d3646',
  '#28374d',
  '#546379',
]
const order = [9, 7, 8, 11, 12, 13, 14, 6, 5, 10, 0, 3, 2, 1, 4]
const blocksInk = [
  '#86a2ca',
  '#bfb4be',
  '#a19eac',
  '#5f5a72',
  '#c2b7b5',
  '#385477',
  '#203956',
  '#393653',
  '#59444e',
  '#423d54',
  '#ae98a9',
  '#87665c',
  '#586183',
  '#705264',
  '#916d73',
]
const outlineInk = [
  '#a2a9bb',
  '#9098aa',
  '#747886',
  '#595a69',
  '#6d7586',
  '#9aa4ba',
  '#191a21',
  '#191a21',
  '#191a21',
  '#1a1b21',
  '#8c919f',
]
const font = '"Manrope Variable",-apple-system,"PingFang TC",sans-serif'

// The camera, satellite sheets, vector geometry and markers share one projection.
export function basemap(c: Pen, frame: Frame, style: MapStyle, detail = 1) {
  load()
  const { x, y, k, l } = projection(frame),
    w = frame.width
  const left = frame.lon - 556 / l,
    right = frame.lon + 556 / l,
    top = frame.lat + 950 / k,
    bottom = frame.lat - 1010 / k
  const full = style === 'full',
    outline = style === 'outline'
  const ink = full ? colors : outline ? outlineInk : blocksInk
  c.fillStyle = outline ? '#101116' : '#101d33'
  c.fillRect(0, 0, 1080, 1920)
  if (full) satellite(c, frame, k, l, features[9])
  c.lineJoin = 'round'
  c.lineCap = 'round'
  const scale = Math.max(0.48, Math.min(1.7, Math.sqrt(26 / w)))
  const lineWidth = [
    1.8,
    2.2 * scale,
    1.5 * scale,
    1.04 * scale,
    1.75 * scale,
    2.9 * scale,
    0,
    0,
    0,
    0,
    1.5,
  ]
  for (const type of order) {
    const tile = type >= 11
    const polygon = (type >= 6 && type <= 9) || tile
    if (tile && (style !== 'blocks' || w > 130)) continue
    if (full && polygon && type !== 9) continue
    if (outline && (type === 7 || type === 8 || type === 3 || type === 4 || (type === 2 && w > 100)))
      continue
    if (
      (type === 3 && w > 65) ||
      (type === 2 && w > 265) ||
      (type === 1 && w > 900) ||
      (type === 4 && w > 575) ||
      (type === 7 && w > 240) ||
      (type === 8 && w > 180)
    )
      continue
    c.fillStyle = ink[type]
    c.strokeStyle = ink[type]
    c.lineWidth = lineWidth[type] || 1
    c.globalAlpha = polygon ? 1 : type === 1 ? 0.62 : type === 4 ? 0.73 : type === 3 ? 0.43 : 0.5
    if (full) c.globalAlpha *= type === 4 ? 0.85 : 0.57
    if (outline) c.globalAlpha = polygon ? 1 : 0.55
    if (type !== 9 && type !== 0 && type !== 10) c.globalAlpha *= detail
    if (c.globalAlpha === 0) continue
    if (type === 4 || type === 10) c.setLineDash(type === 4 ? [6, 6] : [10, 10])
    for (const f of features[type]) {
      if (f.north < bottom || f.south > top) continue
      if ((f.east - f.west) * l < 1.4 && (f.north - f.south) * k < 1.4) continue
      const { xy } = f
      for (let origin = frame.lon - 360; origin <= frame.lon + 360; origin += 360) {
        if (f.east < origin - (frame.lon - left) || f.west > origin + (right - frame.lon)) continue
        c.beginPath()
        for (let i = 1; i < xy.length; i += 2) c.lineTo(540 + (xy[i] - origin) * l, y(xy[i + 1]))
        if (polygon) {
          c.closePath()
          if (!full) c.fill()
          if ((type === 9 && (f.local || !full)) || (outline && type === 6)) {
            c.strokeStyle = f.local ? ink[0] : ink[9]
            c.lineWidth = f.local ? (outline ? 2.5 : 1.8) : 1
            c.stroke()
          } else if (tile) {
            c.lineWidth = 1.6
            c.strokeStyle = '#383349'
            c.stroke()
          }
        } else c.stroke()
      }
    }
    c.setLineDash([])
  }
  c.globalAlpha = 1
}
type Label = {
  lon: number
  lat: number
  dx: number
  dy: number
  name: string
  rank: number
  size: number
  w: number
  h: number
}
// Assign names once in shot coordinates. Project their anchors each frame
// so they stay attached to the same places without scaling the lettering.
export function layoutLabels(
  c: Pen,
  frame: Frame,
  en: boolean,
  track: Point[],
  style: MapStyle,
  space: LabelSpace,
) {
  load()
  const { x, y, k } = projection(frame),
    w = frame.width
  const top = frame.lat + 950 / k,
    bottom = frame.lat - 1010 / k
  const outline = style === 'outline'
  const labels: Label[] = []
  const overview = space.names.size > 0
  // Place the most useful names first, keeping room for the moving light.
  const samples = track.map((p) => ({ x: x(p.lon), y: y(p.lat) }))
  const visible = cities.filter(
    (p) =>
      p.lat > bottom &&
      p.lat < top &&
      x(p.lon) > 30 &&
      x(p.lon) < 1050 &&
      (p.rank === 0 ||
        (p.rank === 1 && w < 455) ||
        (p.rank === 2 && w < 40) ||
        (p.rank === 3 && w < 19) ||
        (p.rank === 4 && w > 1250)),
  )
  const importance = (p: Place) =>
    Math.min(p.rank === 4 ? -1 : p.rank, 3) * 260 + Math.hypot(x(p.lon) - 540, y(p.lat) - 930)
  visible.sort((a, b) => importance(a) - importance(b))
  c.textAlign = 'center'
  c.letterSpacing = '0px'
  for (const place of visible) {
    if (w > 1400 && place.rank !== 4) continue
    if (outline && ((place.rank > 1 && place.rank !== 4) || labels.length >= 7)) continue
    const px = x(place.lon),
      py = y(place.lat)
    if (py < 307 || py > 1498) continue
    const name = label(place, en)
    if (!name || space.names.has(name) || name.length > (en ? 23 : 10)) continue
    const size = (overview ? [34, 31, 29, 27, 40] : [40, 35, 32, 30, 46])[place.rank] - (en ? 3 : 0)
    c.font = (place.rank < 2 ? '590 ' : '500 ') + size + 'px ' + font
    const origin = { x: px, y: py }
    if (!space.free({ ...origin, w: 16, h: 16 })) continue
    const box = space.claim(name, origin, Math.ceil(c.measureText(name).width), size, false, samples)
    if (!box) continue
    space.reserve(origin, 8)
    labels.push({
      lon: place.lon,
      lat: place.lat,
      rank: place.rank,
      size,
      dx: box.x - px,
      dy: box.y - py,
      name,
      w: box.w,
      h: box.h,
    })
    if (
      labels.length >=
      (overview ? (outline ? 5 : style === 'blocks' ? 8 : 10) : style === 'blocks' ? 14 : 18)
    )
      break
  }
  return labels
}
export function lettering(c: Pen, frame: Frame, labels: Label[], opacity: number, obstacles: Rect[]) {
  if (!opacity) return
  const screen = new LabelSpace()
  screen.placed.push(...obstacles)
  const { x, y } = projection(frame)
  c.save()
  c.textAlign = 'center'
  c.letterSpacing = '0px'
  for (const place of labels) {
    const px = x(place.lon),
      py = y(place.lat)
    const ax = px + place.dx,
      ay = py + place.dy
    const box = { x: ax, y: ay, w: place.w, h: place.h }
    const anchor = { x: px, y: py, w: 16, h: 16 }
    if (!screen.free(box) || !screen.free(anchor)) continue
    screen.placed.push(box, anchor)
    const margin = Math.min(
      ax - place.w / 2 - 42,
      1038 - ax - place.w / 2,
      ay - 270 - place.h / 2,
      1526 - ay - place.h / 2,
    )
    c.globalAlpha = opacity * Math.min(1, margin / 56)
    c.font = (place.rank < 2 ? '590 ' : '500 ') + place.size + 'px ' + font
    c.strokeStyle = '#172236ee'
    c.lineWidth = 6
    c.lineJoin = 'round'
    c.textBaseline = 'middle'
    c.strokeText(place.name, ax, ay)
    c.fillStyle = ['#dae1e8', '#bdccdb', '#aebfd1', '#aebfd1', '#e6e8ed'][place.rank]
    c.fillText(place.name, ax, ay)
    c.beginPath()
    c.arc(px, py, place.rank < 2 ? 4.2 : 2.6, 0, Math.PI * 2)
    c.fill()
  }
  c.restore()
}
export function vignette(c: Pen) {
  const fade = c.createLinearGradient(0, 0, 0, 1920)
  for (const [n, s] of [
    [0, '#0d1627ff'],
    [0.11, '#0d1627cd'],
    [0.205, '#0d162710'],
    [0.69, '#0d162700'],
    [0.81, '#0d162781'],
    [0.935, '#0d1627f9'],
    [1, '#0d1627ff'],
  ] as const)
    fade.addColorStop(n, s)
  c.fillStyle = fade
  c.fillRect(0, 0, 1080, 1920)
}
