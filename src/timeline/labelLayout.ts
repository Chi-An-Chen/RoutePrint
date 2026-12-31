// All distances in the 1080 × 1920 print, shared by preview, PNG and movie.
export type Rect = { x: number; y: number; w: number; h: number }
export type XY = { x: number; y: number }

export function overlaps(a: Rect, b: Rect, gap = 0) {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w + 2 * gap && Math.abs(a.y - b.y) * 2 < a.h + b.h + 2 * gap
}

export function safe(box: Rect) {
  return (
    box.x - box.w / 2 >= 44 &&
    box.x + box.w / 2 <= 1036 &&
    box.y - box.h / 2 >= 276 &&
    box.y + box.h / 2 <= 1520 &&
    !overlaps(box, { x: 893, y: 1510, w: 314, h: 94 })
  )
}

export class LabelSpace {
  readonly placed: Rect[] = []
  readonly names = new Set<string>()

  reserve(marker: XY, radius: number) {
    this.placed.push({ x: marker.x, y: marker.y, w: 2 * radius, h: 2 * radius })
  }

  free(box: Rect) {
    return safe(box) && !this.placed.some((p) => overlaps(box, p, 8))
  }

  // Try alternatives around the actual anchor. Never move a location to make
  // room for a label, or let a secondary name obscure a destination.
  claim(name: string, anchor: XY, width: number, height: number, primary: boolean, avoid: XY[]) {
    if (this.names.has(name)) return
    const { x, y } = anchor
    const w = width + 18,
      h = height + 16
    const side = (x > 540 ? -1 : 1) * (w / 2 + (primary ? 51 : 12))
    const step = h / 2 + (primary ? 51 : 12)
    const vertical = [
      [0, -step],
      [0, step],
    ]
    const lateral = [
      [side, 0],
      [-side, 0],
    ]
    const offsets = primary
      ? [...lateral, ...vertical, [side, -step], [-side, -step], [side, step], [-side, step]]
      : [...vertical, ...lateral]
    for (const [dx, dy] of offsets) {
      const box = { x: x + dx, y: y + dy, w, h }
      if (!this.free(box)) continue
      if (avoid.some((p) => Math.abs(p.x - box.x) < w / 2 + 15 && Math.abs(p.y - box.y) < h / 2 + 15))
        continue
      this.placed.push(box)
      this.names.add(name)
      return box
    }
  }
}
