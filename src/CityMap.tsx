import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Icon } from './icons'
import './city-map.css'

type Point = [number, number]
type Marker = { lon: number; lat: number; name: string }
type Props = {
  en: boolean
  dark: boolean
  center?: Point
  centerName?: string
  markers: Marker[]
  onSelect: (lon: number, lat: number, label: string) => void
}
type MapData = {
  roads: { k: string; n: string; p: Point[] }[]
  parks: Point[][]
  water: Point[][]
  buildings: Point[][]
  boundary: Point[][]
  labels: (Marker & { kind: string })[]
}
type Location = { inside: boolean; district: string; name: string }
type View = { lon: number; lat: number; scale: number }
type Size = { w: number; h: number }
type Box = { x: number; y: number; w: number; h: number }
type Hit = Box & { target: Marker }

// North-up, local tangent plane at Taipei. Scale is metres per CSS pixel.
const X = 100880,
  Y = 110780
const city: Point = [121.5623, 25.0853]
const minScale = 0.29
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
function transform(v: View, from: Point, to: Point, scale: number): View {
  return {
    lon: clamp(v.lon + (from[0] * v.scale - to[0] * scale) / X, 121.45, 121.675),
    lat: clamp(v.lat - (from[1] * v.scale - to[1] * scale) / Y, 24.953, 25.217),
    scale,
  }
}
function extent({ lon, lat, scale }: View, { w, h }: Size) {
  if (!w || !h) return ''
  const dx = (w * scale * 0.58) / X,
    dy = (h * scale * 0.58) / Y
  const bbox = [
    Math.max(121.415, lon - dx),
    Math.max(24.927, lat - dy),
    Math.min(121.71, lon + dx),
    Math.min(25.248, lat + dy),
  ]
  return '/api/map?bbox=' + bbox.map((n) => n.toFixed(6)).join(',') + '&purpose=pick'
}

// Keep the old vectors visible while panning. Lookups carry a request tag
// so the preceding point can never be confirmed for a new cursor position.
function useLookup<T>(url: string, retry: number) {
  const [result, set] = useState<{ url: string; value?: T; error?: boolean }>({ url: '' })
  useEffect(() => {
    if (!url) return
    const request = new AbortController()
    const timeout = window.setTimeout(async () => {
      try {
        const response = await fetch(url, { signal: request.signal })
        if (!response.ok) throw Error()
        const value = await response.json()
        if (!request.signal.aborted) set({ url, value })
      } catch {
        if (!request.signal.aborted) set((old) => ({ url, value: old.value, error: true }))
      }
    }, 130)
    return () => {
      clearTimeout(timeout)
      request.abort()
    }
  }, [url, retry])
  return { loading: result.url !== url, error: result.url === url && result.error, value: result.value }
}

function rank(k: string) {
  return /^(trunk|primary|motorway)/.test(k)
    ? 3
    : /^(secondary|tertiary)/.test(k)
      ? 2
      : /^(residential|living_street|unclassified|pedestrian|road)/.test(k)
        ? 1
        : 0
}
function draw(
  canvas: HTMLCanvasElement,
  data: MapData,
  v: View,
  size: Size,
  markers: Marker[],
  dark: boolean,
) {
  const { w, h } = size
  const dpr = Math.min(devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr)
  if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr)
  const c = canvas.getContext('2d')!
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  const { scale } = v
  const x = (lon: number) => w / 2 + ((lon - v.lon) * X) / scale
  const y = (lat: number) => h / 2 + ((v.lat - lat) * Y) / scale
  const paper = dark ? '#20222c' : '#eeeae1'
  const ink = dark ? '#f2f0eb' : '#23232a'
  const blue = dark ? '#a3b9ff' : '#234ccb'
  c.fillStyle = paper
  c.fillRect(0, 0, w, h)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  function trace(path: Path2D, p: Point[]) {
    if (!p.length) return
    path.moveTo(x(p[0][0]), y(p[0][1]))
    for (let i = 1; i < p.length; i++) path.lineTo(x(p[i][0]), y(p[i][1]))
  }
  function areas(paths: Point[][], color: string) {
    const layer = new Path2D()
    for (const p of paths) {
      trace(layer, p)
      layer.closePath()
    }
    c.fillStyle = color
    c.fill(layer)
  }
  areas(data.parks, dark ? '#393745' : '#ded7c7')
  areas(data.water, dark ? '#35466c' : '#c2d1eb')
  if (scale < 5) areas(data.buildings, dark ? '#30323f' : '#dedbd3')

  const strokes = [new Path2D(), new Path2D(), new Path2D(), new Path2D()]
  const streets: { name: string; px: number; py: number; angle: number; weight: number }[] = []
  for (const { k, n, p } of data.roads) {
    const level = rank(k)
    if (scale > 8 && level < 1) continue
    trace(strokes[level], p)
    if (!n || n.length > 13 || scale > [1.2, 2.7, 5, 21][level]) continue
    // Choose a long visible portion, including cases where both ends are off-screen.
    let longest = 0
    let best
    for (let i = 1; i < p.length; i++) {
      const sx = x(p[i - 1][0]),
        sy = y(p[i - 1][1])
      const dx = x(p[i][0]) - sx,
        dy = y(p[i][1]) - sy
      const t = clamp(((w / 2 - sx) * dx + (h / 2 - sy) * dy) / (dx * dx + dy * dy || 1), 0.12, 0.88)
      const px = sx + dx * t,
        py = sy + dy * t
      const length = Math.hypot(dx, dy)
      if (length <= longest || px < 0 || px > w || py < 0 || py > h) continue
      longest = length
      best = { name: n, px, py, angle: Math.atan2(dy, dx), weight: level * 100 + Math.min(96, length) }
    }
    if (best && longest > 6) streets.push(best)
  }
  const roads = dark
    ? ['#404351', '#565865', '#73747d', '#90909a']
    : ['#d3cfc8', '#faf9f7', '#fff', '#fff']
  for (let i = 0; i < strokes.length; i++) {
    c.strokeStyle = roads[i]
    c.lineWidth = clamp([1.8, 5, 10, 14][i] / scale, [0.8, 1.1, 1.5, 2][i], [1.5, 5, 9, 12][i])
    c.stroke(strokes[i])
  }
  if (data.boundary?.length) {
    const border = new Path2D()
    for (const ring of data.boundary) {
      trace(border, ring)
      border.closePath()
    }
    const exterior = new Path2D(border)
    exterior.rect(0, 0, w, h)
    c.fillStyle = dark ? '#12131c83' : '#f3f0e9a6'
    c.fill(exterior, 'evenodd')
    c.setLineDash([5, 5])
    c.lineWidth = 1.2
    c.strokeStyle = dark ? '#e7b19a88' : '#96503975'
    c.stroke(border)
    c.setLineDash([])
  }

  const occupied: Box[] = [
    { x: w / 2 - 14, y: h / 2 - 38, w: 28, h: 42 },
    { x: w - 57, y: 0, w: 57, h: 151 },
    { x: 0, y: 0, w: 150, h: 34 },
    { x: 0, y: h - 24, w, h: 24 },
  ]
  const hits: Hit[] = []
  const shown = new Set<string>()
  c.textBaseline = 'middle'
  c.textAlign = 'center'
  const maxCount = Math.max(6, Math.floor((w * h) / (scale < 1.5 ? 6700 : 8500)))
  function label(
    name: string,
    px: number,
    py: number,
    color: string,
    angle = 0,
    marker?: Marker,
    pinned = false,
  ) {
    if (!name || shown.has(name) || px < 0 || px > w || py < 0 || py > h || shown.size >= maxCount)
      return
    const fs = pinned ? 13 : marker ? 12 : 11
    c.font = (marker ? '610 ' : '500 ') + fs + 'px "Manrope Variable", "PingFang TC", sans-serif'
    const width = c.measureText(name).width
    if (width > w * 0.6) return
    if (angle > Math.PI / 2) angle -= Math.PI
    if (angle < -Math.PI / 2) angle += Math.PI
    const cos = Math.abs(Math.cos(angle)),
      sin = Math.abs(Math.sin(angle))
    const bx = width * cos + fs * sin + 11,
      by = width * sin + fs * cos + 8
    const cx = marker ? clamp(px, bx / 2 + 2, w - bx / 2 - 2) : px
    for (const offset of marker ? [-15, 15] : [0]) {
      const cy = py + offset,
        box = { x: cx - bx / 2, y: cy - by / 2, w: bx, h: by }
      if (box.x < 1 || box.y < 1 || box.x + bx > w - 1 || box.y + by > h - 1) continue
      if (
        occupied.some(
          (b) => b.x < box.x + bx && b.x + b.w > box.x && b.y < box.y + by && b.y + b.h > box.y,
        )
      )
        continue
      occupied.push(box)
      shown.add(name)
      c.save()
      c.translate(cx, cy)
      c.rotate(angle)
      c.strokeStyle = paper
      c.lineWidth = 3
      c.strokeText(name, 0, 0)
      c.fillStyle = color
      c.fillText(name, 0, 0)
      c.restore()
      if (marker) {
        hits.push({ ...box, target: marker })
        c.beginPath()
        c.arc(px, py, pinned ? 5 : 2.4, 0, Math.PI * 2)
        c.fillStyle = pinned ? blue : color
        c.strokeStyle = paper
        c.lineWidth = 2
        c.stroke()
        c.fill()
      }
      return
    }
  }
  for (const p of markers) label(p.name, x(p.lon), y(p.lat), blue, 0, p, true)
  // Reserve room for street names even in dense shopping neighbourhoods.
  const labels = data.labels || []
  for (const p of labels) {
    if (p.kind === '行政區' && scale > 15) label(p.name, x(p.lon), y(p.lat), ink, 0, p)
    if (/捷運站|車站/.test(p.kind) && scale < 55) label(p.name, x(p.lon), y(p.lat), blue, 0, p)
  }
  const sorted = streets.sort((a, b) => b.weight - a.weight)
  for (const p of sorted)
    if (p.weight >= 200) label(p.name, p.px, p.py, dark ? '#d1d0d6' : '#57535b', p.angle)
  if (scale < 18)
    for (const p of labels) {
      if (shown.size > maxCount * 0.72) break
      if (/景點|博物館|公園|商場|學校|藝文/.test(p.kind)) label(p.name, x(p.lon), y(p.lat), ink, 0, p)
    }
  for (const p of sorted)
    if (p.weight < 200) label(p.name, p.px, p.py, dark ? '#c3c3cc' : '#615d64', p.angle)
  if (scale < 5)
    for (const p of labels) {
      if (p.kind === '道路' || p.kind === '行政區' || (scale > 1.6 && /銀行|醫院/.test(p.name))) continue
      label(p.name, x(p.lon), y(p.lat), ink, 0, p)
    }
  return hits
}

export function CityMap({
  en,
  dark,
  center = [121.52033, 25.052857],
  centerName,
  markers,
  onSelect,
}: Props) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const id = useId()
  const canvas = useRef<HTMLCanvasElement>(null)
  const hits = useRef<Hit[]>([])
  const [size, resize] = useState({ w: 0, h: 0 })
  const [lon, lat] = center
  const home = { lon, lat, scale: 2.35 }
  const [view, setView] = useState<View>(home)
  const [title, setTitle] = useState('')
  const [retry, setRetry] = useState(0)
  const maxScale = Math.max(28000 / Math.max(1, size.w), 32000 / Math.max(1, size.h))
  const wide = view.scale > 24
  const url = extent(view, size)
  const point = 'lon=' + view.lon.toFixed(6) + '&lat=' + view.lat.toFixed(6)
  const map = useLookup<MapData>(url, retry)
  const place = useLookup<Location>('/api/locate?' + point, retry)
  const failed = map.error || place.error
  const selected = !failed && !place.loading && place.value?.inside
  const suggested = selected
    ? (view.lon === lon && view.lat === lat && centerName) ||
      place.value?.name ||
      place.value?.district ||
      tr('地圖選點', 'Map pin')
    : ''
  const status = failed
    ? tr('無法讀取地圖', 'Map unavailable')
    : place.loading
      ? tr('尋找位置…', 'Locating…')
      : !selected
        ? tr('請在臺北市內選點', 'Choose a point in Taipei City')
        : [place.value?.district, view.lat.toFixed(5) + '° N', view.lon.toFixed(5) + '° E']
            .filter(Boolean)
            .join(' · ')

  useEffect(() => {
    setView({ lon, lat, scale: 2.35 })
    setTitle('')
  }, [lon, lat])
  useLayoutEffect(() => {
    const el = canvas.current!
    const observer = new ResizeObserver(() => {
      resize({ w: el.clientWidth, h: el.clientHeight })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!map.value || !size.w || !size.h) return
    hits.current = draw(canvas.current!, map.value, view, size, markers, dark)
  }, [map.value, view, size, markers, dark])

  const zoom = (factor: number) =>
    setView((v) => ({ ...v, scale: clamp(v.scale * factor, minScale, maxScale) }))
  useEffect(() => {
    const el = canvas.current!
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const anchor: Point = [
        e.clientX - rect.left - rect.width / 2,
        e.clientY - rect.top - rect.height / 2,
      ]
      setView((v) =>
        transform(
          v,
          anchor,
          anchor,
          clamp(
            v.scale * Math.exp(clamp(e.deltaY * (e.deltaMode ? 0.045 : 0.002), -0.7, 0.7)),
            minScale,
            maxScale,
          ),
        ),
      )
      setTitle('')
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [maxScale])

  const pointers = useRef(new Map<number, Point>())
  const tap = useRef<Point | null>(null)
  function position(e: PointerEvent<HTMLCanvasElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect()
    return [e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2]
  }
  function end(e: PointerEvent<HTMLCanvasElement>) {
    if (!pointers.current.delete(e.pointerId)) return
    if (tap.current && e.type === 'pointerup') {
      const [dx, dy] = position(e)
      const hit = hits.current.find(
        (b) =>
          Math.abs(b.x + b.w / 2 - dx - size.w / 2) <= b.w / 2 &&
          Math.abs(b.y + b.h / 2 - dy - size.h / 2) <= b.h / 2,
      )
      // An overview tap jumps into the neighbourhood for accurate street placement.
      setView((v) => {
        const next = hit
          ? { ...v, lon: hit.target.lon, lat: hit.target.lat }
          : transform(v, [dx, dy], [0, 0], v.scale)
        return wide ? { ...next, scale: 4.5 } : next
      })
      setTitle(!wide && hit ? hit.target.name : '')
    }
    tap.current = null
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const active = pointers.current
    const old = active.get(e.pointerId)
    if (!old) return
    const next = position(e)
    if (tap.current && Math.hypot(next[0] - tap.current[0], next[1] - tap.current[1]) < 4) return
    tap.current = null
    active.set(e.pointerId, next)
    setTitle('')
    const other = Array.from(active.values()).find((p) => p !== next)
    if (other) {
      const mid = ([x, y]: Point): Point => [(other[0] + x) / 2, (other[1] + y) / 2]
      const dist = ([x, y]: Point) => Math.max(1, Math.hypot(x - other[0], y - other[1]))
      setView((v) =>
        transform(v, mid(old), mid(next), clamp((v.scale * dist(old)) / dist(next), minScale, maxScale)),
      )
    } else setView((v) => transform(v, old, next, v.scale))
  }
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]
  const distance = steps.filter((m) => m / view.scale <= Math.min(70, size.w / 4)).pop() || 1
  const confirm = () => {
    if (selected && map.value)
      onSelect(Number(view.lon.toFixed(6)), Number(view.lat.toFixed(6)), title.trim() || suggested)
  }
  const overview = view.scale >= maxScale * 0.9
  return (
    <section className="city-map" aria-label={tr('地圖選點', 'Pick on map')}>
      <div className="city-map-view">
        <canvas
          ref={canvas}
          tabIndex={0}
          data-id="city-map"
          role="application"
          aria-label={tr(
            '臺北市地圖。方向鍵移動，按加減號縮放，Enter 確認。',
            'Taipei map. Pan with arrows, zoom with plus and minus, press Enter to confirm.',
          )}
          aria-describedby={id}
          onKeyDown={(e) => {
            const offset: Record<string, Point> = {
              ArrowUp: [0, -1],
              ArrowDown: [0, 1],
              ArrowLeft: [-1, 0],
              ArrowRight: [1, 0],
            }
            if (offset[e.key]) {
              const [x, y] = offset[e.key],
                step = e.shiftKey ? 3 : 36
              setView((v) => transform(v, [x * step, y * step], [0, 0], v.scale))
              setTitle('')
            } else if (e.key === '+' || e.key === '=') zoom(0.5)
            else if (e.key === '-') zoom(2)
            else if (e.key === 'Home') {
              setView(home)
              setTitle('')
            } else if (e.key === 'Enter') confirm()
            else return
            e.preventDefault()
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || pointers.current.size >= 2) return
            e.currentTarget.setPointerCapture(e.pointerId)
            const p = position(e)
            pointers.current.set(e.pointerId, p)
            tap.current = pointers.current.size === 1 ? p : null
          }}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={end}
        />
        <div className="city-map-caption" aria-hidden="true">
          {map.loading
            ? tr('載入地圖…', 'Loading map…')
            : wide
              ? tr('輕點放大街區', 'Tap to zoom in')
              : tr('輕點或拖曳選點', 'Tap or drag to place pin')}
        </div>
        <div className="city-map-pin" aria-hidden="true">
          <svg width="30" height="38" viewBox="0 0 30 38" fill="none">
            <path
              d="M15 36C13 30 2 22 2 15a13 13 0 1 1 26 0c0 7-11 15-13 21Z"
              fill="currentColor"
              stroke="#fff"
              strokeWidth="2"
            />
            <circle cx="15" cy="15" r="5.1" fill="#fff" />
          </svg>
        </div>
        <div className="city-map-tools">
          <button
            type="button"
            data-id="map-zoom-in"
            aria-label={tr('放大', 'Zoom in')}
            disabled={view.scale <= minScale}
            onClick={() => zoom(0.5)}
          >
            <Icon name="plus" size={18} />
          </button>
          <button
            type="button"
            data-id="map-zoom-out"
            aria-label={tr('縮小', 'Zoom out')}
            disabled={overview}
            onClick={() => zoom(2)}
          >
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 10h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            data-id="map-overview"
            title={overview ? tr('回到原位置', 'Original view') : tr('全市地圖', 'Entire city')}
            aria-label={overview ? tr('回到原位置', 'Original view') : tr('全市地圖', 'Entire city')}
            onClick={() => {
              setView(overview ? home : { lon: city[0], lat: city[1], scale: maxScale })
              setTitle('')
            }}
          >
            <Icon name={overview ? 'reset' : 'expand'} size={17} />
          </button>
        </div>
        <div className="city-map-scale" aria-hidden="true">
          {distance >= 1000 ? distance / 1000 + ' km' : distance + ' m'}
          <i style={{ width: distance / view.scale }} />
        </div>
        <div className="city-map-credit">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            © OpenStreetMap contributors
          </a>{' '}
          ·{' '}
          <a href="https://data.gov.tw/license" target="_blank" rel="noreferrer">
            {tr('臺北市政府', 'Taipei City')}
          </a>
        </div>
      </div>
      <div className="city-map-footer">
        <div className="city-map-title">
          <input
            data-id="map-label"
            aria-label={tr('自訂地點名稱', 'Custom place name')}
            autoComplete="off"
            maxLength={28}
            disabled={!selected}
            value={title}
            placeholder={suggested || tr('地點名稱', 'Place name')}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                confirm()
              }
            }}
          />
          <Icon name="pen" size={16} />
        </div>
        {failed ? (
          <button type="button" className="primary" onClick={() => setRetry((i) => i + 1)}>
            {tr('重試', 'Retry')}
          </button>
        ) : (
          <button
            type="button"
            data-id="map-confirm"
            className="primary"
            disabled={!selected || !map.value}
            onClick={confirm}
          >
            {tr('選擇這裡', 'Use pin')}
          </button>
        )}
      </div>
      <small id={id} role="status">
        {status}
      </small>
    </section>
  )
}
