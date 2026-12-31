import type { Mode } from './trip.ts'
export const layerNames = {
  roads: '街道',
  buildings: '建築',
  terrain: '綠地水域',
  streets: '路名',
  places: '地點名',
  text: '海報文字',
} as const
export type Layer = keyof typeof layerNames
export type Layers = Record<Layer, boolean>

const blank: Layers = {
  roads: false,
  buildings: false,
  terrain: false,
  streets: false,
  places: false,
  text: true,
}
const network = { ...blank, roads: true, places: true }
const city = { ...network, buildings: true, terrain: true }
export const levels = { 留白: blank, 路網: network, 街區: city, 完整: { ...city, streets: true } }
export const presets = Object.keys(levels) as (keyof typeof levels)[]
export const layerKeys = Object.keys(layerNames) as Layer[]
export const defaults: Record<Mode, Layers> = { geometry: blank, contour: city, rhythm: city }
export const currentDetail = (layers: Layers) =>
  presets.find((n) => layerKeys.every((k) => k === 'text' || levels[n][k] === layers[k]))
export const hasMap = (layers: Layers) =>
  layers.roads || layers.buildings || layers.terrain || layers.streets
export const describe = (layers: Layers) =>
  (currentDetail(layers) ?? '自訂') + (layers.text ? '' : '・無字')
