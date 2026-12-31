import type { Layer, levels } from './layers'
import type { Mode, Place } from './trip'

export type Language = 'zh' | 'en'
const storageKey = 'routeprint.lang'

export function initialLanguage(): Language {
  try {
    return localStorage.getItem(storageKey) === 'en' ? 'en' : 'zh'
  } catch {
    return 'zh'
  }
}

export function rememberLanguage(lang: Language) {
  try {
    localStorage.setItem(storageKey, lang)
  } catch {
    // Some browsers block storage in private or file:// contexts.
  }
}

export const englishModes: Record<Mode, string> = {
  geometry: 'Geometry',
  contour: 'Contour',
  rhythm: 'Rhythm',
}
export const englishLevels: Record<keyof typeof levels, string> = {
  留白: 'Bare',
  路網: 'Streets',
  街區: 'Blocks',
  完整: 'Full',
}
export const englishLayers: Record<Layer, string> = {
  roads: 'Streets',
  buildings: 'Buildings',
  terrain: 'Parks & water',
  streets: 'Road names',
  places: 'Places',
  text: 'Poster text',
}
const inks: Record<string, string> = {
  鈷藍: 'Cobalt',
  炭黑: 'Carbon',
  朱紅: 'Vermilion',
  深綠: 'Forest',
}
export function localizedInk(name: string, lang: Language) {
  return lang === 'en' ? (inks[name] ?? name) : name
}

const details: Record<string, string> = {
  zhongshan: 'Exit 4',
  shuanglian: 'Exit 1',
  chifeng: 'Lane 41 entrance',
  spot: 'Zhongshan N. Rd., Sec. 2',
  moca: 'Chang’an W. Rd.',
  ningxia: 'Nanjing W. Rd. entrance',
}
export function locationDetail(place: Place, lang: Language) {
  return lang === 'en' ? (details[place.id] ?? '') : place.detail
}

export function extraMinutes(seconds: number) {
  const total = Math.abs(seconds)
  if (total < 30) return 'Same ETA'
  return (seconds > 0 ? '+' : '−') + (total < 60 ? '<1' : Math.round(total / 60)) + ' min'
}
