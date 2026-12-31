// Run against a localhost instance with ROUTING_PROVIDER=local. No billable API calls.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const base = process.env.ROUTEPRINT_URL || 'http://127.0.0.1:4174'
const dir = process.env.CAPTURES
if (dir) await mkdir(dir, { recursive: true })
const testWebkit = process.env.ENGINE === 'webkit'
const browser = testWebkit ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
page.setDefaultTimeout(11000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const routes = []
page.on('request', (r) => {
  if (/^https?:/.test(r.url()) && !r.url().startsWith(base + '/')) errors.push('external request')
  if (r.url().endsWith('/api/route')) routes.push(r.postDataJSON().points)
})
const el = (id) => page.locator('[data-id="' + id + '"]')
const click = (id) => el(id).click()
const shot = async (name) => {
  if (dir) await page.screenshot({ path: join(dir, 'city-' + name + '.png'), animations: 'disabled' })
}
const settled = async () => {
  await page.locator('dialog[open]').waitFor({ state: 'hidden' })
  await page.waitForTimeout(280)
}
async function search(field, q) {
  await click(field)
  await el('search').fill(q)
  await page.waitForSelector('.place-list .select-place')
  await page.waitForTimeout(230)
}
const result = () => page.locator('.place-row .select-place').first()
const choose = async () => {
  await result().click()
  await settled()
}
try {
  assert.equal((await (await page.request.get(base + '/api/status')).json()).provider, 'local')
  await page.goto(base + '/')
  await page.waitForSelector('.city-available .download:enabled')
  await shot('start')
  await search('from', '國父紀念館站')
  await shot('results')
  assert.match(await result().innerText(), /國父紀念館/)
  await choose()
  assert.equal(routes[0].length, 2, 'new locations drop the original sample detour')
  await search('to', '台北101')
  await el('search').press('Enter')
  await settled()
  assert.match(await el('to').innerText(), /101/)
  await search('via', '台北市政府')
  await choose()
  assert.match(await el('via').innerText(), /市政府/)
  await page.locator('[data-level="完整"]').click()
  await shot('poster')
  const link = await page.locator('.navigate').getAttribute('href')
  assert.ok(link.includes('waypoints='))
  const count = routes.length
  for (const key of ['contour', 'rhythm', 'geometry']) await click(key)
  const download = page.waitForEvent('download')
  await click('save')
  const file = await download
  assert.equal(await file.failure(), null)
  if (dir) await file.saveAs(join(dir, 'city-print.png'))
  assert.equal(routes.length, count)
  await click('via')
  await click('map-pick')
  await page.waitForSelector('[data-id="map-confirm"]:enabled')
  await page.waitForTimeout(320)
  await shot('map')
  await click('map-zoom-in')
  const rect = await el('city-map').boundingBox()
  await el('city-map').click({ position: { x: rect.width / 2 + 84, y: rect.height / 2 + 65 } })
  await page.waitForSelector('[data-id="map-confirm"]:enabled')
  await el('map-label').fill('散步的轉角')
  await click('map-confirm')
  await settled()
  assert.match(await el('via').innerText(), /散步的轉角/)
  assert.notEqual(await page.locator('.navigate').getAttribute('href'), link)
  assert.equal(routes.at(-1).length, 3)
  const pair = routes.at(-1)
  await page.locator('.swap').click()
  await page.waitForFunction(() => document.querySelector('.field.from').innerText.includes('101'))
  assert.deepEqual(routes.at(-1), pair.slice().reverse())
  await page.locator('.stop .remove').click()
  await page.waitForSelector('.stop:not(.added)')
  assert.ok(!(await page.locator('.navigate').getAttribute('href')).includes('waypoints='))
  await search('via', '台北市政府')
  await choose()
  await page.setViewportSize({ width: 390, height: 844 })
  await click('theme')
  await page.waitForTimeout(210)
  await shot('mobile')
  await search('from', '信義路5段7號')
  assert.match(await result().innerText(), /信義路五段7號/)
  await shot('address')
  await page.locator('.locate-place').first().click()
  await page.waitForSelector('[data-id="map-confirm"]:enabled')
  assert.equal(await el('map-label').getAttribute('placeholder'), '信義路五段7號')
  await page.waitForTimeout(220)
  await shot('mobile-map')
  await page.keyboard.press('Escape')
  await settled()
  await click('language')
  await page.setViewportSize({ width: 320, height: 700 })
  await search('to', 'Taipei 101')
  await shot('tiny')
  assert.ok(await page.locator('dialog').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
  await page.keyboard.press('Escape')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await page.locator('.reset').click()
  assert.match(await page.locator('.facts').innerText(), /702/)
  assert.deepEqual(errors, [])
  console.log(
    'Taipei search, 3 stops, map, swap, print, address, EN and mobile passed.',
    routes.length,
    'local route plans',
  )
} finally {
  await browser.close()
}
