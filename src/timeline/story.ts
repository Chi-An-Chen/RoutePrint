import type { Album, Month } from './model'

export const pad = (n: number) => String(n).padStart(2, '0')
export const monthName = (month: Month) => month.year + '.' + pad(month.month)
export const range = (months: Month[]) =>
  months.length === 1
    ? monthName(months[0])
    : monthName(months[0]) + ' — ' + monthName(months[months.length - 1])
export type Chapter = {
  start: number
  end: number
  months: Month[]
  starts: number[]
  finish: number
}
export type Story = { chapters: Chapter[]; duration: number }
export function makeStory(album: Album): Story {
  const chapters: Chapter[] = []
  let time = 0
  for (let i = 0; i < album.months.length; i += 15) {
    const months = album.months.slice(i, i + 15)
    const count = months.length
    const duration = count === 1 ? 8 : Math.max(10, Math.round((30 * count) / 15))
    const start = time
    time += duration
    const finish = time - (count === 1 ? 1.8 : 3.74)
    const share = months.map((m) => Math.sqrt(m.samples || Math.min(100, m.events)))
    const total = share.reduce((a, b) => a + b, 0) || 1
    const base = Math.min(0.9, (finish - start - 1) / count)
    let cursor = start
    const starts = share.map((weight, k) => {
      const mark = cursor
      cursor += (k === 0 ? 1 : 0) + base + ((finish - start - 1 - base * count) * weight) / total
      return mark
    })
    chapters.push({ start, end: time, months, starts, finish })
  }
  return { duration: time, chapters }
}

export function position(story: Story, time: number) {
  const page = Math.max(
    0,
    story.chapters.findIndex((c) => time < c.end),
  )
  const chapter = time >= story.duration ? story.chapters.length - 1 : page
  const c = story.chapters[chapter]
  let index = 0
  while (index + 1 < c.starts.length && time >= c.starts[index + 1]) index++
  const a = c.starts[index],
    b = c.starts[index + 1] ?? c.finish
  const progress = Math.max(0, Math.min(1, (time - a) / (b - a)))
  return { chapter, c, index, progress, month: c.months[index], complete: time >= c.finish }
}
