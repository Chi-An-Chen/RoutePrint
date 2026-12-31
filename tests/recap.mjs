// Exercise the standalone map offline. All tracks and screenshots are synthetic.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright-core'

const url = pathToFileURL(resolve('dist/timeline/index.html')).href
const captures = process.env.CAPTURES
if (captures) await mkdir(captures, { recursive: true })

function trip(date, lat, lon) {
  return {
    startTime: date + 'T06:00:00+08:00',
    endTime: date + 'T06:45:00+08:00',
    timelinePath: Array.from({ length: 36 }, (_, i) => ({
      durationMinutesOffsetFromStartTime: i,
      point: 'geo:' + (lat + i * 0.0014) + ',' + (lon + Math.sin(i / 4) * 0.012),
    })),
  }
}

// Both boundary dates start on the previous UTC day. Adjacent days in the
// same two months have distant tracks, so rounding to months changes the map.
const selected = [trip('2024-02-29', 25.03, 121.51), trip('2024-03-01', 24.13, 120.68)]
const history = [
  trip('2024-01-04', 25.03, 121.52),
  trip('2024-02-28', 22.63, 120.32),
  ...selected,
  trip('2024-03-02', 23.98, 121.6),
  ...Array.from({ length: 9 }, (_, i) =>
    trip('2024-' + String(i + 4).padStart(2, '0') + '-11', 24.98 - i * 0.26, 121.52 - i * 0.15),
  ),
].reverse()

const browser =
  process.env.ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const desktop = { width: 1440, height: 900 }
const page = await browser.newPage({ viewport: desktop, reducedMotion: 'no-preference' })
page.setDefaultTimeout(10000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('websocket', () => errors.push('WebSocket'))
await page.context().route(/^https?:/i, (route) => {
  errors.push('external HTTP request')
  return route.abort()
})
const get = (id) => page.locator('[data-id="' + id + '"]')
const playing = (state) => page.locator('[data-id=toggle][data-playing="' + state + '"]').waitFor()
const duration = async () => Number(await get('scrub').getAttribute('max'))
const position = () => get('scrub').evaluate((el) => el.valueAsNumber)
const advance = (t) =>
  page.waitForFunction((at) => document.querySelector('[data-id=scrub]').valueAsNumber > at, t)
async function upload(semanticSegments) {
  await page.locator('input[type=file]').setInputFiles({
    name: 'synthetic-recap.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ semanticSegments })),
  })
  await playing(true)
  await advance(0.2)
}
async function mode(recap) {
  await get(recap ? 'recap' : 'chronological').click()
  assert.equal(await get('recap').getAttribute('aria-pressed'), String(recap))
  if (recap) assert.equal(await duration(), 30)
}
async function layout(name) {
  for (const width of [desktop.width, 390, 320, 768]) {
    await page.setViewportSize({
      width,
      height: width === desktop.width ? 900 : width === 320 ? 640 : 844,
    })
    // The app clips overflow. Check the controls themselves as well as the document.
    const clipped = await page.evaluate(() => {
      const issues = []
      if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('page')
      for (const el of document.querySelectorAll('[data-id]')) {
        const rect = el.getBoundingClientRect()
        if (rect.width && (rect.left < -1 || rect.right > innerWidth + 1)) issues.push(el.dataset.id)
      }
      const row = [...document.querySelectorAll('.date-range input, .date-range button')].map((el) =>
        el.getBoundingClientRect(),
      )
      if (row.length) {
        for (const edge of ['top', 'bottom']) {
          if (row.some((rect) => Math.abs(rect[edge] - row[0][edge]) > 0.5))
            issues.push(edge + ' of date controls')
        }
      }
      return issues
    })
    assert.deepEqual(clipped, [], name + ' layout at ' + width)
    if (captures && (width === desktop.width || width === 390)) {
      const suffix = width === 390 ? '-mobile' : ''
      await page.screenshot({
        path: join(captures, 'timeline-recap-' + name + suffix + '.png'),
        fullPage: true,
      })
    }
  }
  await page.setViewportSize(desktop)
}

async function preview(speed) {
  await get('speed').selectOption(String(speed))
  await playing(true)
  assert.equal(await duration(), 30, 'preview rate keeps the film duration')
  // Measure between actual slider updates using the browser's animation clock.
  // This excludes Playwright round trips, including the initial selection.
  const rate = await get('scrub').evaluate(async (el) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const start = await frame()
    let last = el.valueAsNumber
    let first
    for (;;) {
      const now = await frame()
      if (now - start > 5000) throw Error('playback did not advance')
      const time = el.valueAsNumber
      if (time === last) continue
      last = time
      first ??= { now, time }
      if (now - first.now >= 700) return (1000 * (time - first.time)) / (now - first.now)
    }
  })
  assert.ok(Math.abs(rate / speed - 1) < 0.2, 'expected ' + speed + '×, measured ' + rate + '×')
}

async function overview() {
  await get('scrub').press('End')
  await playing(false)
  assert.equal(await position(), await duration())
  // Compare only the map, ignoring date labels and the playback controls.
  return get('movie').evaluate((canvas) => {
    const sample = document.createElement('canvas')
    sample.width = 72
    sample.height = 80
    const ctx = sample.getContext('2d')
    ctx.drawImage(canvas, 0, 300, 1080, 1200, 0, 0, 72, 80)
    return Array.from(ctx.getImageData(0, 0, 72, 80).data)
  })
}
async function dates(from, to) {
  await get('from').fill(from)
  await get('to').fill(to)
  const apply = get('apply-range')
  if (await apply.isEnabled()) await apply.click()
}

try {
  await page.goto(url)
  await get('sample').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.context().setOffline(true)
  await upload(history)
  assert.equal(await get('day').inputValue(), '')
  assert.equal(await get('speed').inputValue(), '1')
  const full = await duration()
  assert.ok(full > 30)
  await mode(true)
  await get('replay').click()
  for (const speed of [0.5, 2, 1.5, 1]) await preview(speed)
  await get('toggle').click()
  await playing(false)
  const paused = await position()
  await get('speed').selectOption('1.5')
  await playing(false)
  assert.equal(await position(), paused)
  assert.equal(await duration(), 30)
  await layout('active')
  await overview()
  await mode(false)
  assert.equal(await duration(), full)

  await get('replay').click()
  await playing(true)
  await get('day').selectOption('range')
  await dates('2024-03-01', '2024-02-29')
  assert.equal(await duration(), full, 'reversed bounds preserve the original journey')
  await dates('2024-02-04', '2024-02-08')
  assert.equal(await duration(), full, 'empty interval preserves the original journey')
  await page.locator('.date-range + [role=alert]').waitFor()
  await dates('2024-02-29', '2024-03-01')
  await playing(true)
  await advance(0.6)
  const filtered = await duration()
  assert.ok(filtered > 0 && filtered < full)
  const filteredMap = await overview()
  await mode(true)
  await get('replay').click()
  await advance(2)
  await get('toggle').click()
  await playing(false)
  assert.equal(await get('from').inputValue(), '2024-02-29')
  assert.equal(await get('to').inputValue(), '2024-03-01')
  await layout('range')
  await get('language').click()
  for (const width of [320, 390, 801, 820, 960, 1024]) {
    await page.setViewportSize({ width, height: 900 })
    const aligned = await page.evaluate(() => {
      const row = document.querySelector('.export-actions')
      const [a, b] = Array.from(row.querySelectorAll('button'), (el) => el.getBoundingClientRect())
      return (
        Math.abs(a.width - b.width) < 0.5 &&
        Math.abs(b.right - row.getBoundingClientRect().right) < 0.5 &&
        Array.from(row.querySelectorAll('button')).every((el) => el.scrollWidth <= el.clientWidth + 1)
      )
    })
    assert.ok(aligned, 'English export row fits at ' + width)
  }
  await page.setViewportSize(desktop)
  await get('language').click()
  const saved = await position()
  await get('prints').click()
  await get('map').click()
  assert.equal(await position(), saved)
  assert.equal(await get('from').inputValue(), '2024-02-29')
  assert.equal(await get('to').inputValue(), '2024-03-01')
  assert.equal(await get('recap').getAttribute('aria-pressed'), 'true')
  assert.equal(await duration(), 30)
  for (const mode of ['dark', 'light']) {
    if ((await page.locator('html').getAttribute('data-theme')) !== mode) await get('theme').click()
    const apply = get('apply-range')
    await apply.hover()
    await page.waitForTimeout(260)
    const hover = await apply.evaluate((el) => {
      const style = getComputedStyle(el)
      return [style.color, style.backgroundColor]
    })
    const intensity = (color) => {
      const [r, g, b, a = 1] = color.match(/[0-9.]+/g).map(Number)
      assert.equal(a, 1, 'Apply retains an opaque background on hover in ' + mode)
      const lum = (v) => (v / 255 <= 0.04045 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4)
      return 0.2126 * lum(r) + 0.7152 * lum(g) + 0.0722 * lum(b)
    }
    const [fg, bg] = hover.map(intensity)
    assert.ok(
      (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) > 4.5,
      'Apply readable on hover in ' + mode,
    )
  }
  await get('theme').click()
  await mode(false)
  assert.equal(await duration(), filtered)
  await get('day').selectOption('')
  assert.equal(await duration(), full)
  await get('prints').click()
  for (const id of ['day', 'from', 'to', 'apply-range', 'speed', 'recap', 'chronological'])
    assert.ok(await get(id).isHidden(), id + ' hidden in prints')
  await get('map').click()
  assert.equal(await duration(), full)

  await get('clear').click()
  await get('sample').waitFor()
  await upload(selected)
  assert.equal(await duration(), filtered, 'inclusive dates match a two-day import')
  const reference = await overview()
  const difference = reference.reduce((n, v, i) => n + Math.abs(v - filteredMap[i]), 0)
  assert.ok(difference / reference.length < 1, 'the selected map includes only the two boundary days')
  await get('clear').click()
  await get('sample').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Date filtering, preview speeds, 30-second recap, view switching and mobile layout passed.',
  )
} finally {
  await browser.close()
}
