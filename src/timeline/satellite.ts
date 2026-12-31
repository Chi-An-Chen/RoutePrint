// Fixed WMS mosaics, independent of the selected file.
// EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH
// (Contains modified Copernicus Sentinel data 2016 & 2017). CC BY 4.0.
import world from './data/World.jpg'
import asia from './data/Asia.jpg'
import island from './data/Island.jpg'
import north from './data/North.jpg'
import type { Frame } from './journey'

const sheets = (
  [
    [world, -180, -90, 180, 90],
    [asia, 100, 10, 160, 60],
    [island, 119, 21.5, 122.5, 25.5],
    [north, 120, 24, 122, 25.5],
  ] as const
).map(([url, west, south, east, north]) => {
  const img = new Image()
  img.src = url
  return { img, west, south, east, north }
})
export const sheetsReady = Promise.allSettled(sheets.map((s) => s.img.decode()))

type Pen = CanvasRenderingContext2D
type Land = { west: number; east: number; south: number; north: number; xy: number[] }
type Layer = {
  img: HTMLImageElement
  x: number
  y: number
  w: number
  h: number
  across: boolean
  down: boolean
}
const offsets = [-360, 0, 360]
const feather = 0.04
let layer: Pen | undefined

// Blend in sheet coordinates so the transition stays put while the camera moves.
// Only an edge in view needs a transparent buffer. Reuse one viewport-sized
// buffer instead of retaining another decoded copy of each full-resolution JPEG.
function blend(c: Pen, { img, x, y, w, h, across, down }: Layer) {
  const p = (layer ??= document.createElement('canvas').getContext('2d')!)
  const { width, height } = c.canvas
  if (p.canvas.width < width || p.canvas.height < height) {
    p.canvas.width = width
    p.canvas.height = height
  }
  // Limit compositing to the sheet's visible pixels, including subpixel edges.
  const scale = width / 1080
  const left = Math.max(0, Math.floor(x * scale)),
    top = Math.max(0, Math.floor(y * scale))
  const dx = Math.min(width, Math.ceil((x + w) * scale)) - left
  const dy = Math.min(height, Math.ceil((y + h) * scale)) - top
  p.save()
  p.clearRect(left, top, dx, dy)
  p.scale(scale, scale)
  p.drawImage(img, x, y, w, h)
  p.globalCompositeOperation = 'destination-out'
  function fade(g: CanvasGradient) {
    g.addColorStop(0, '#000')
    g.addColorStop(feather, 'transparent')
    g.addColorStop(1 - feather, 'transparent')
    g.addColorStop(1, '#000')
    p.fillStyle = g
    p.fillRect(left / scale, top / scale, dx / scale, dy / scale)
  }
  if (across) fade(p.createLinearGradient(x, 0, x + w, 0))
  if (down) fade(p.createLinearGradient(0, y, 0, y + h))
  p.restore()
  c.drawImage(p.canvas, left, top, dx, dy, left / scale, top / scale, dx / scale, dy / scale)
}

export function satellite(c: Pen, frame: Frame, k: number, l: number, land: readonly Land[]) {
  c.save()
  c.imageSmoothingEnabled = true
  c.fillStyle = '#15233a'
  c.fillRect(0, 0, 1080, 1920)
  // WGS84 sheets and the vector base use the exact same equirectangular projection.
  const visible: Layer[] = []
  for (const { img, west, east, south, north } of sheets) {
    if (!img.naturalWidth) continue
    const top = 930 + (frame.lat - north) * k
    const height = (north - south) * k
    if (top >= 1920 || top + height <= 0) continue
    for (const offset of offsets) {
      const left = 540 + (west + offset - frame.lon) * l
      const width = (east - west) * l
      if (left >= 1080 || left + width <= 0) continue
      const across = west !== -180 && (left + width * feather > 0 || left + width * (1 - feather) < 1080)
      const down = west !== -180 && (top + height * feather > 0 || top + height * (1 - feather) < 1920)
      // A close-up wholly inside this sheet needs none of the coarser ones.
      if (west !== -180 && !across && !down) visible.length = 0
      visible.push({ img, x: left, y: top, w: width, h: height, across, down })
    }
  }
  for (const plate of visible) {
    if (plate.across || plate.down) blend(c, plate)
    else c.drawImage(plate.img, plate.x, plate.y, plate.w, plate.h)
  }
  // World.jpg has a white swath across its outermost columns in the Bering
  // Strait. Limit only those highlights, without shifting or mirroring land.
  const top = 930 + (frame.lat - 73) * k
  if (top < 1920 && top + 12 * k > 0) {
    for (const lon of [-180, 180]) {
      const x = 540 + (lon - frame.lon) * l
      if (x < -2.5 * l || x > 1080 + 2.5 * l) continue
      const shade = c.createLinearGradient(x - 2.5 * l, 0, x + 2.5 * l, 0)
      shade.addColorStop(0, 'transparent')
      shade.addColorStop(0.23, '#40474b')
      shade.addColorStop(0.77, '#40474b')
      shade.addColorStop(1, 'transparent')
      c.globalCompositeOperation = 'darken'
      c.fillStyle = shade
      c.fillRect(x - 2.5 * l, top, 5 * l, 12 * k)
    }
  }
  // A cool ink wash keeps terrain legible under the warm travel light.
  c.globalCompositeOperation = 'color'
  c.fillStyle = 'rgba(66,84,113,.83)'
  c.fillRect(0, 0, 1080, 1920)
  c.globalCompositeOperation = 'source-over'
  c.fillStyle = 'rgba(7,15,34,.39)'
  c.fillRect(0, 0, 1080, 1920)
  // The source mosaics also contain hard scene cuts over open water. Use
  // the atlas's closed land rings, including islands and wrapped coastlines.
  // A single even-odd fill avoids strokes along internal continent splits.
  const pixel = 1080 / c.canvas.width
  const ocean = new Path2D()
  ocean.rect(0, 0, 1080, 1920)
  for (const ring of land) {
    const { west, east, north, south, xy } = ring
    const y = 930 + (frame.lat - north) * k
    if (y > 1920 || 930 + (frame.lat - south) * k < 0) continue
    if ((east - west) * l < pixel && (north - south) * k < pixel) continue
    for (const offset of offsets) {
      const origin = frame.lon - offset
      const x = 540 + (west - origin) * l
      if (x > 1080 || 540 + (east - origin) * l < 0) continue
      let px = 540 + (xy[1] - origin) * l,
        py = 930 + (frame.lat - xy[2]) * k
      ocean.moveTo(px, py)
      for (let i = 3; i < xy.length; i += 2) {
        const u = 540 + (xy[i] - origin) * l,
          v = 930 + (frame.lat - xy[i + 1]) * k
        // The source has metre-scale shorelines even during a transoceanic
        // pan. Omit points less than half a physical pixel from the last one.
        if ((u - px) ** 2 + (v - py) ** 2 < 0.25 * pixel * pixel) continue
        ocean.lineTo(u, v)
        px = u
        py = v
      }
      ocean.closePath()
    }
  }
  c.fillStyle = '#14223a'
  c.fill(ocean, 'evenodd')
  c.restore()
}
