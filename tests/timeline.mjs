// Only synthetic records enter this test. File selection never needs a local history file.
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright-core'

const captures = process.env.CAPTURES
if (captures) await mkdir(captures, { recursive: true })
const url = pathToFileURL(resolve('dist/timeline/index.html')).href + '#prints'
const marker = 'synthetic-private-id'
const records = Array.from({ length: 15 }, (_, month) => {
  const day = new Date(Date.UTC(2024, month, 11)).toISOString().slice(0, 10)
  const at = (clock) => day + 'T' + clock + ':00+08:00'
  const timelinePath = Array.from({ length: month === 3 ? 1 : 20 }, (_, i) => ({
    point: 'geo:' + (-25 + Math.sin(i / 5) / 100) + ',' + (-145 + Math.cos(i / 6 + month) / 100),
    durationMinutesOffsetFromStartTime: String(i * 2),
  }))
  return [
    {
      startTime: at('08:00'),
      endTime: at('08:40'),
      activity: {
        start: timelinePath[0].point,
        end: timelinePath.at(-1).point,
        distanceMeters: '3100',
        topCandidate: { type: 'WALKING', probability: '0.92' },
      },
    },
    { startTime: at('08:00'), endTime: at('09:00'), timelinePath },
    {
      startTime: at('08:40'),
      endTime: at('09:10'),
      visit: {
        hierarchyLevel: '0',
        topCandidate: { placeID: marker, placeLocation: timelinePath.at(-1).point },
      },
    },
  ]
})
  .flat()
  .reverse()

const browser =
  process.env.ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  acceptDownloads: true,
  reducedMotion: 'no-preference',
})
page.setDefaultTimeout(8500)
const violations = []
page.on('pageerror', (e) => violations.push(e.message))
page.on('websocket', () => violations.push('WebSocket'))
page.on('console', (m) => {
  if (m.text().includes(marker)) violations.push('private value in console')
})
await page.context().route(/^https?:/i, (r) => {
  violations.push('external HTTP request')
  return r.abort()
})
await page.addInitScript(() => {
  // Catch writes even when removed immediately afterwards.
  window.storageWrites = 0
  const save = Storage.prototype.setItem
  Storage.prototype.setItem = function (...args) {
    window.storageWrites++
    return save.apply(this, args)
  }
  window.blockedRequests = 0
  window.addEventListener('securitypolicyviolation', (e) => {
    if (e.effectiveDirective === 'connect-src') window.blockedRequests++
  })
})
const get = (id) => page.locator('[data-id="' + id + '"]')
const upload = (text) =>
  page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: marker + '.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    })
const position = () => get('scrub').evaluate((el) => el.valueAsNumber)
const playing = (value) => page.locator('[data-id="toggle"][data-playing="' + value + '"]').waitFor()
const capture = async (name) => {
  if (captures)
    await page.screenshot({ path: join(captures, 'timeline-' + name + '.png'), fullPage: true })
}
const frame = () =>
  get('movie').evaluate((el) => {
    const sample = document.createElement('canvas')
    sample.width = 90
    sample.height = 160
    sample.getContext('2d').drawImage(el, 0, 0, 90, 160)
    return sample.toDataURL()
  })
async function checkPrivate() {
  assert.equal(page.url(), url)
  assert.ok(!(await page.locator('body').innerText()).includes(marker))
  const writes = await page.evaluate(() => {
    let total = window.storageWrites + window.blockedRequests
    for (const k of ['localStorage', 'sessionStorage']) {
      try {
        total += window[k].length
      } catch {
        /* file: storage unavailable */
      }
    }
    return total
  })
  assert.equal(writes, 0, 'no stored records, preferences, or blocked connections')
  assert.deepEqual(violations, [])
}
async function print() {
  const next = page.waitForEvent('download')
  await get('save-print').click()
  const file = await next
  assert.ok(!file.suggestedFilename().includes(marker))
  const chunks = []
  for await (const chunk of await file.createReadStream()) chunks.push(chunk)
  const png = Buffer.concat(chunks)
  assert.equal(png.readUInt32BE(0), 0x89504e47)
  assert.ok(png.readUInt32BE(16) >= 1080 && png.readUInt32BE(20) >= 1350, 'full-size PNG')
  assert.ok(!png.includes(marker))
  return png
}
try {
  await page.goto(url)
  await get('sample').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await capture('start')
  await upload(JSON.stringify(records))
  await playing(true)
  await page.waitForFunction(() => Number(document.querySelector('[data-id=scrub]').value) > 0.2)
  const earlier = await position()
  const inMotion = await frame()
  await page.waitForTimeout(650)
  assert.ok((await position()) > earlier, 'selecting a file starts playback without confirmation')
  assert.ok((await frame()) !== inMotion, 'animation advances visually')
  await get('toggle').click()
  await playing(false)
  const paused = await position()
  await page.waitForTimeout(260)
  assert.equal(await position(), paused)
  await capture('paused')
  await checkPrivate()
  const printDuring = await print()
  await get('scrub').press('End')
  const duration = Number(await get('scrub').getAttribute('max'))
  assert.ok(Math.abs(duration - (await position())) < 0.1 && duration > paused)
  await capture('final')
  assert.ok(printDuring.equals(await print()), 'the PNG always contains the final print')
  await get('replay').click()
  await playing(true)
  assert.ok((await position()) < duration / 2, 'replay starts from the beginning')
  await page.waitForFunction(() => Number(document.querySelector('[data-id=scrub]').value) > 0.6)
  const beforeRestart = await position()
  await get('replay').click()
  assert.ok((await position()) < beforeRestart, 'replay resets even while playing')
  await get('clear').click()
  await get('sample').waitFor()
  await get('scrub').waitFor({ state: 'hidden' })
  await checkPrivate()

  await page.context().setOffline(true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await upload('{"invalid":')
  await page.getByRole('alert').first().waitFor()
  await capture('invalid')
  const sparse = records.find((r) => r.timelinePath?.length === 1)
  await upload(JSON.stringify([sparse]))
  await playing(false)
  await page.getByRole('alert').first().waitFor({ state: 'hidden' })
  const end = await position()
  assert.ok(end > 0 && Math.abs(end - Number(await get('scrub').getAttribute('max'))) < 0.1)
  await page.waitForTimeout(250)
  assert.equal(await position(), end, 'reduced motion opens the final print')
  await capture('mobile')
  for (const [width, height] of [
    [390, 844],
    [320, 640],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'layout at ' + width,
    )
  }
  await get('replay').click()
  await playing(true)
  await get('clear').click()
  await get('sample').click()
  await get('scrub').waitFor()
  await get('language').click()
  await get('theme').click()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
  await page.getByRole('button', { name: 'Help' }).click()
  await page.getByRole('dialog').waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const drop = async (data) =>
    page.locator('.timeline').evaluate((el, text) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File([text], 'test.json', { type: 'application/json' }))
      el.dispatchEvent(
        new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }),
      )
    }, JSON.stringify(data))
  await drop([
    ...records,
    { ...sparse, startTime: '2025-04-01T00:00:00Z', endTime: '2025-04-01T01:00:00Z' },
  ])
  await playing(true)
  assert.equal(await get('scrub').getAttribute('max'), '38')
  await get('end').click()
  await playing(false)
  assert.match(await page.locator('.film-title h1').innerText(), /2024.01.*2025.03/)
  await page.getByRole('button', { name: 'Next month' }).click()
  assert.equal(await page.locator('.film-title h1').innerText(), '2025.04')
  await page.getByRole('button', { name: 'Previous month' }).click()
  assert.equal(await page.locator('.film-title h1').innerText(), '2025.03')
  await upload(JSON.stringify([sparse]))
  await playing(true)
  assert.equal(await get('scrub').getAttribute('max'), '8')
  if (process.env.TEST_MOVIE && (await get('save-film').count())) {
    const ready = page.waitForEvent('download', { timeout: 65000 })
    await get('save-film').click()
    const movie = await ready
    assert.match(movie.suggestedFilename(), /^Routeprint-Timeline\.(mp4|webm)$/)
    assert.equal(await movie.failure(), null)
    let bytes = 0
    for await (const chunk of await movie.createReadStream()) bytes += chunk.length
    assert.ok(bytes > 10000, 'nonempty video download')
    console.log('Animation download verified', movie.suggestedFilename(), bytes)
  }
  await get('clear').click()
  await checkPrivate()
  console.log(
    'Timeline: file import, playback, export, reset, offline, privacy, mobile and reduced motion passed.',
  )
} finally {
  await browser.close()
}
