import {
  combine,
  type Point,
  type Trip,
  type CityLayers,
  type Leg,
  type Stops,
  type RouteProvider,
} from './trip'

type RouteReply = {
  provider: RouteProvider
  fallback?: string
  gaps: number[]
  legs: Leg[]
  direct: Leg
}

export async function detectHost(signal: AbortSignal) {
  if (location.protocol === 'file:' || import.meta.env.MODE === 'demo') return null
  const r = await fetch('/api/status', { signal })
  if (!r.ok) return null
  const data = await r.json()
  return data.city === 'Taipei' ? (data.provider as RouteProvider) : null
}

export function routeBox(path: Point[]) {
  let west = 180,
    east = -180,
    south = 90,
    north = -90
  for (const [x, y] of path) {
    west = Math.min(x, west)
    east = Math.max(x, east)
    south = Math.min(y, south)
    north = Math.max(y, north)
  }
  const x = (west + east) / 2,
    y = (north + south) / 2
  const m = Math.max(...path.map(([u, v]) => Math.hypot((u - x) * 100880, (v - y) * 110780)))
  // The circular print reaches furthest (419px / 306px). Keep room for line caps.
  const half = Math.max(150, 1.43 * m, (north - south) * 110780 * 0.9, (east - west) * 100880 * 0.83)
  return [x - half / 100880, y - half / 110780, x + half / 100880, y + half / 110780]
    .map((n) => n.toFixed(6))
    .join(',')
}

export async function plan(stops: Stops, signal: AbortSignal): Promise<Trip> {
  const points = [stops.from, ...(stops.via ? [stops.via] : []), stops.to].map((p) => [p.lon, p.lat])
  const response = await fetch('/api/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ points }),
    signal,
  })
  if (!response.ok) throw new Error((await response.json()).error)
  const { provider, legs, direct, gaps, fallback }: RouteReply = await response.json()
  const snapped = {
    from: { ...stops.from, pin: direct.p[0] },
    to: { ...stops.to, pin: direct.p.at(-1) },
    via: stops.via ? { ...stops.via, pin: legs[0].p.at(-1) } : null,
  }
  const trip = combine(snapped, direct, legs)
  const bbox = routeBox([...trip.direct.p, ...trip.walk.p])
  const layerResponse = await fetch('/api/map?bbox=' + bbox, { signal })
  if (!layerResponse.ok) throw new Error('map')
  const map: CityLayers = await layerResponse.json()
  if (!Array.isArray(map.roads)) throw new Error('map')
  return { ...trip, map, provider, gaps, fallback }
}

export function routeProblem(error: unknown, en: boolean) {
  const labels: Record<string, [string, string]> = {
    outside: ['請在台北市界內選點。', 'Choose a point in Taipei City.'],
    same: [
      '兩個地點太近或落在同一路口，請換一個位置。',
      'These stops overlap. Pick a different location.',
    ],
    far: [
      '附近找不到可步行的道路，請在地圖上改選靠近入口的位置。',
      'No walkable street nearby. Move the pin closer to an entrance.',
    ],
    unreachable: [
      '找不到連續的步行路線，請試試附近的路口。',
      'No continuous walking route. Try a nearby intersection.',
    ],
    map: ['底圖讀取失敗，請再試一次。', 'The map could not load. Try again.'],
    service: ['暫時無法規劃，請稍後再試。', 'Unable to plan this walk. Try again.'],
  }
  return (labels[error instanceof Error ? error.message : 'service'] ?? labels.service)[en ? 1 : 0]
}
