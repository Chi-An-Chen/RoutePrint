import { inkList } from './trip.ts'

export const DEFAULT_CUSTOM = '#725586'
const papers = ['#f8f7ef', '#f6f4eb', '#fff7e9', '#f8f8ed']
const light = papers[0],
  dark = '#1c2026'

export function normalizeHex(value: string): string | null {
  const digits = value.trim().replace(/^#/, '')
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(digits)) return null
  return '#' + (digits.length === 3 ? digits.replace(/./g, '$&$&') : digits).toUpperCase()
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((channel) => {
    const v = channel / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const x = luminance(a) + 0.05,
    y = luminance(b) + 0.05
  return Math.max(x / y, y / x)
}

// A neutral dark or warm white fits most hues. Only use absolute black/white
// when neither neutral gives 4.5:1 on a mid-tone background.
export function onInk(color: string) {
  if (contrast(color, light) >= 4.5) return light
  if (contrast(color, dark) >= 4.5) return dark
  return luminance(color) > 0.179 ? '#000000' : '#ffffff'
}

function readableText(color: string, paper: string) {
  if (contrast(color, paper) >= 4.5) return color
  const channels = rgb(color)
  const end = paper === dark ? 255 : 0
  for (let step = 1; step <= 20; step++) {
    const tone =
      '#' +
      channels
        .map((v) =>
          Math.round(v + ((end - v) * step) / 20)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    if (contrast(tone, paper) >= 4.5) return tone
  }
  return onInk(paper)
}

// Presets retain their hand-tuned line, type, and paper colors.
// A custom hex drives the exact line color (or background on Rhythm).
export function resolveInk(index: number, custom: string | undefined, reverse: boolean) {
  const preset = inkList[index]
  if (preset)
    return {
      bg: reverse ? preset.dark : papers[index],
      fg: reverse ? papers[index] : preset.dark,
      line: reverse ? papers[index] : preset.line,
      label: '#2b2c29',
      accent: index === 2 ? '#303b37' : '#c54a2e',
      custom: false,
      darkPaper: false,
    }
  const color = normalizeHex(custom ?? '') ?? DEFAULT_CUSTOM
  const darkPaper = !reverse && contrast(color, light) < 3
  const bg = reverse ? color : darkPaper ? dark : light
  const fg = reverse ? onInk(color) : readableText(color, bg)
  const label = darkPaper ? light : '#2b2c29'
  const stamp = darkPaper ? '#ff967a' : '#c54a2e'
  return {
    bg,
    fg,
    line: reverse ? fg : color,
    label,
    accent: contrast(color, stamp) < 1.35 ? label : stamp,
    custom: true,
    darkPaper,
  }
}
export type PrintInk = ReturnType<typeof resolveInk>
