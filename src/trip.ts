import records from './data/routes.json' with { type: 'json' }
import { detourLoops } from './detour.ts'

export type Point = [number, number]
export type Place = (typeof records.places)[number] & {
  kind?: string
  district?: string
  source?: 'address' | 'park' | 'mrt' | 'osm' | 'pin'
  pin?: Point
}
export type CityLayers = {
  roads: { k: string; n: string; p: Point[] }[]
  parks: Point[][]
  buildings: Point[][]
  water: Point[][]
  detail: boolean
}
export type Stops = { from: Place; to: Place; via: Place | null }
export type RouteProvider = 'local' | 'geoapify'
export type Trip = Stops & {
  direct: Leg
  walk: Leg
  loops: Point[][]
  map?: CityLayers
  provider?: RouteProvider
  fallback?: string
  gaps?: number[]
}
export type Leg = { p: Point[]; ticks: number[]; m: number; s: number }
export const places = records.places
const routes = records.routes as unknown as Record<string, Leg>
export const place = (id: string) => places.find((p) => p.id === id)!
export const inkList = [
  { name: '鈷藍', color: '#234ccb', line: '#1744c6', dark: '#193989', bg: '#f9f8f2' },
  { name: '炭黑', color: '#242522', line: '#242522', dark: '#18191b', bg: '#f6f4ed' },
  { name: '朱紅', color: '#e45132', line: '#cf4226', dark: '#93301d', bg: '#fff6eb' },
  { name: '深綠', color: '#285a49', line: '#17644f', dark: '#144837', bg: '#f5f6ed' },
]
export type Selection = { from: string; to: string; via: string }
export const initial: Selection = { from: 'zhongshan', to: 'shuanglian', via: 'chifeng' }
export const modes = { geometry: '幾何', contour: '輪廓', rhythm: '節奏' } as const
export type Mode = keyof typeof modes
export const mins = (s: number) => Math.max(1, Math.round(s / 60))
export function durationDelta(seconds: number) {
  const delta = Math.abs(seconds)
  if (delta < 30) return '約同時抵達'
  return (
    (seconds > 0 ? '多走 ' : '省下 ') +
    (delta < 60 ? '不到 1' : '約 ' + Math.round(delta / 60)) +
    ' 分鐘'
  )
}
export function trip(selection: Selection): Trip {
  const { from, to, via } = selection
  const direct = routes[from + '-' + to]
  const base = { from: place(from), to: place(to), via: via ? place(via) : null, direct }
  if (!direct) throw Error('請選擇兩個不同的地點')
  if (via && !base.via) throw Error('途經點沒有連續的步行路線')
  return combine(base, direct, via ? [routes[from + '-' + via], routes[via + '-' + to]] : [])
}
export function combine(stops: Stops, direct: Leg, legs: Leg[]): Trip {
  const base = { ...stops, direct }
  if (!stops.via) return { ...base, walk: direct, loops: [] }
  const [a, b] = legs
  if (!a || !b || a.p.at(-1)!.some((x, i) => x !== b.p[0][i])) throw Error('途經點沒有連續的步行路線')
  const p = a.p.concat(b.p.slice(1))
  const walk = {
    p,
    m: a.m + b.m,
    s: a.s + b.s,
    ticks: [...a.ticks, ...b.ticks.map((i) => i + a.p.length - 1)],
  }
  return { ...base, walk, loops: direct.p.length + p.length < 2400 ? detourLoops(direct.p, p) : [] }
}
export function navigation(t: Trip) {
  const xy = (p: Place) => p.lat + ',' + p.lon
  const params = new URLSearchParams({
    api: '1',
    origin: xy(t.from),
    destination: xy(t.to),
    travelmode: 'walking',
  })
  if (t.via) params.set('waypoints', xy(t.via))
  return 'https://www.google.com/maps/dir/?' + params.toString()
}
