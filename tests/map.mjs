// Run against the standalone file. Screenshots use only its built-in example.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright-core'

const url = pathToFileURL(resolve('dist/timeline/index.html')).href
const captures = process.env.CAPTURES
if (captures) await mkdir(captures, { recursive: true })
const marker = 'synthetic-map-private-id'
const styles = ['full', 'outline', 'blocks']

// Synthetic curves near Taipei, in reverse input order. The middle day is longest.
function trip(date, length) {
  const at = (clock) => date + 'T' + clock + ':00+08:00'
  const timelinePath = Array.from({ length }, (_, i) => ({
    durationMinutesOffsetFromStartTime: i,
    point: 'geo:' + (25.04 + i * 0.0018) + ',' + (121.52 + Math.sin(i / 4) * 0.012),
  }))
  const interval = { startTime: at('09:00'), endTime: at('09:45') }
  return [
    { ...interval, activity: { start: timelinePath[0].point, end: timelinePath.at(-1).point } },
    { ...interval, timelinePath },
    {
      startTime: interval.endTime,
      endTime: at('10:30'),
      visit: { topCandidate: { placeID: marker, placeLocation: timelinePath.at(-1).point } },
    },
  ]
}
const semanticSegments = [
  ...trip('2024-01-09', 18),
  ...trip('2024-02-17', 38),
  ...trip('2024-03-11', 22),
].reverse()

const browser =
  process.env.ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const desktop = { width: 1440, height: 900 }
const page = await browser.newPage({ viewport: desktop, reducedMotion: 'no-preference' })
page.setDefaultTimeout(10000)
const violations = []
page.on('pageerror', (e) => violations.push(e.message))
page.on('websocket', () => violations.push('WebSocket'))
page.on('console', (m) => {
  if (m.text().includes(marker)) violations.push('private identifier logged')
})
await page.context().route(/^https?:/i, (r) => {
  violations.push('external HTTP request')
  return r.abort()
})
await page.addInitScript(() => {
  window.privacyEvents = []
  const save = Storage.prototype.setItem
  Storage.prototype.setItem = function (...args) {
    window.privacyEvents.push('storage write')
    return save.apply(this, args)
  }
  window.addEventListener('securitypolicyviolation', (e) => {
    if (e.effectiveDirective === 'connect-src') window.privacyEvents.push('blocked connection')
  })
})

const get = (id) => page.locator('[data-id="' + id + '"]')
const pressed = async (id, expected = true) =>
  assert.equal(await get(id).getAttribute('aria-pressed'), String(expected), id + ' selection')
const playing = (state) => page.locator('[data-id=toggle][data-playing="' + state + '"]').waitFor()
const position = () => get('scrub').evaluate((el) => el.valueAsNumber)
const duration = async () => Number(await get('scrub').getAttribute('max'))
const advance = (at) =>
  page.waitForFunction((t) => document.querySelector('[data-id=scrub]').valueAsNumber > t, at)
const title = () => page.locator('.film-title h1').innerText()
const capture = async (name) => {
  if (captures)
    await page.screenshot({ path: join(captures, 'timeline-map-' + name + '.png'), fullPage: true })
}

// Exclude the clock, captions and progress bar when checking visible changes.
const pixels = () =>
  get('movie').evaluate((canvas) => {
    const sample = document.createElement('canvas')
    sample.width = 72
    sample.height = 80
    const c = sample.getContext('2d')
    c.drawImage(canvas, 0, 300, 1080, 1200, 0, 0, 72, 80)
    return Array.from(c.getImageData(0, 0, 72, 80).data)
  })
function changed(a, b) {
  let count = 0
  for (let i = 0; i < a.length; i += 4) {
    const delta = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
    if (delta > 6) count++
  }
  return count / (a.length / 4)
}
async function checkStyles(landing) {
  const paused = landing ? null : await position()
  const frames = []
  for (const id of styles) {
    await get(id).click()
    for (const option of styles) await pressed(option, option === id)
    const frame = await pixels()
    for (const previous of frames) assert.ok(changed(frame, previous) > 0.02, id + ' changes the map')
    frames.push(frame)
    if (landing) await capture(id)
    else {
      await playing(false)
      assert.equal(await position(), paused, 'style changes keep the paused frame')
    }
  }
  await get('full').click()
  assert.ok(changed(await pixels(), frames[0]) < 0.01, 'returning to full restores the same view')
  if (!landing) assert.equal(await position(), paused)
}

async function checkPrivacy() {
  assert.equal(page.url(), url)
  assert.ok(!(await page.locator('body').innerText()).includes(marker))
  assert.deepEqual(
    await page.evaluate(() => {
      const events = [...window.privacyEvents]
      for (const key of ['localStorage', 'sessionStorage']) {
        try {
          if (window[key].length) events.push(key)
        } catch {
          // Some file origins have no storage.
        }
      }
      return events
    }),
    [],
  )
  assert.deepEqual(violations, [])
}

try {
  await page.goto(url)
  await get('sample').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(
    () =>
      document.querySelector('[data-id=movie]').getContext('2d').getImageData(540, 960, 1, 1).data[3] >
      0,
  )
  await pressed('map')
  await pressed('prints', false)
  await checkStyles(true)

  await page.context().setOffline(true)
  await page.locator('input[type=file]').setInputFiles({
    name: marker + '.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ semanticSegments })),
  })
  await playing(true)
  await advance(0.5)
  const first = await pixels()
  await advance((await position()) + 0.55)
  await get('toggle').click()
  await playing(false)
  assert.ok(changed(first, await pixels()) > 0, 'an imported map animates without another click')
  const mapDuration = await duration()
  const paused = await position()
  assert.ok(paused > 0 && paused < mapDuration)
  await checkStyles(false)
  await checkPrivacy()

  const month = await title()
  await get('prints').click()
  await pressed('prints')
  await playing(false)
  for (const id of ['day', ...styles]) assert.ok(await get(id).isHidden(), id + ' hidden in prints')
  assert.equal(await title(), month)
  assert.equal(await duration(), 10, 'three synthetic months retain their print timing')
  assert.notEqual(mapDuration, await duration())
  await get('map').click()
  await pressed('map')
  await playing(false)
  assert.equal(await title(), month)
  assert.equal(await duration(), mapDuration)
  assert.ok(Math.abs((await position()) - paused) < 0.05, 'round trip preserves monthly progress')

  await get('day').selectOption('featured')
  await playing(true)
  assert.equal(await title(), '2024.02.17')
  assert.equal(await get('day').inputValue(), '1-17')
  assert.ok((await duration()) < mapDuration)
  await get('day').selectOption('0-9')
  assert.equal(await title(), '2024.01.09')
  await get('day').selectOption('')
  assert.equal(await duration(), mapDuration)
  await get('clear').click()
  await get('sample').waitFor()
  await get('scrub').waitFor({ state: 'hidden' })
  await checkPrivacy()

  await page.setViewportSize({ width: 390, height: 844 })
  await get('sample').click()
  await playing(true)
  await advance(1.8)
  await get('toggle').click()
  await playing(false)
  await get('layers').click()
  await get('blocks').click()
  assert.equal(await get('blocks').isHidden(), true, 'style picker closes after selection')
  assert.match(await get('layers').innerText(), /地塊|Blocks/)
  await capture('mobile-active')
  for (const width of [390, 320, 768]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'layout at ' + width,
    )
  }
  await get('clear').click()
  await checkPrivacy()
  console.log(
    'Map playback, styles, print switch, day selection, offline privacy and mobile layout passed.',
  )
} finally {
  await browser.close()
}
