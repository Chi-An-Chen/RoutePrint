import { chromium, webkit } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const captures = process.env.CAPTURES
if (captures) await mkdir(captures, { recursive: true })
const browser =
  process.env.ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  acceptDownloads: true,
  reducedMotion: 'no-preference',
})
page.setDefaultTimeout(6000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) errors.push(r.url())
})
const get = (id) => page.locator('[data-id="' + id + '"]')
const click = (id) => get(id).click()
const paper = () => page.locator('.paper canvas:first-child').evaluate((el) => el.toDataURL())
const scene = () => page.locator('.motion canvas').evaluate((el) => el.toDataURL())
const slider = (id) => page.locator('dialog input[data-control="' + id + '"]')
const motionValues = () =>
  Promise.all(['intensity', 'speed', 'links'].map((id) => slider(id).inputValue()))
const motionDefaults = ['68', '1', '55']
async function checkMotion(playing, reason) {
  // Wait for the canvas to resize and repaint before comparing two frames.
  await page.waitForTimeout(140)
  const before = await scene()
  await page.waitForTimeout(260)
  assert.equal((await scene()) !== before, playing, reason)
}
const shot = async (id) => {
  if (captures)
    await page.screenshot({ path: join(captures, id + '.png'), fullPage: true, animations: 'disabled' })
}
async function open(file) {
  await page.goto(pathToFileURL(resolve(file)).href)
  await page.waitForSelector('.inspector .download:enabled')
  await page.evaluate(() => document.fonts.ready)
}
async function widths(viewports) {
  for (const width of viewports) {
    await page.setViewportSize({ width, height: width < 850 ? 844 : 900 })
    const layout = await page.evaluate(() => {
      const box = document.querySelector('.mast').getBoundingClientRect()
      const dl = document.querySelector('.header-buttons').getBoundingClientRect()
      const brand = document.querySelector('.brand').getBoundingClientRect()
      const scenes = document.querySelector('.demo-bar')?.getBoundingClientRect()
      const firstRow = scenes && scenes.top < dl.bottom
      return [
        firstRow ? brand.right - scenes.left : 0,
        firstRow ? scenes.right - dl.left : 0,
        document.documentElement.scrollWidth - innerWidth,
        dl.right - box.right,
        brand.right - dl.left,
      ]
    })
    assert.ok(
      layout.every((n) => n <= 1),
      width + ' ' + JSON.stringify(layout),
    )
  }
}
try {
  await open('dist/index.html')
  const initial = await paper()
  const nav = await page.locator('.navigate').getAttribute('href')
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-Hant-TW')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  assert.equal(await page.locator('.demo-bar').count(), 0)
  assert.ok(await page.locator('.scene-ab canvas').isVisible())
  await checkMotion(true, 'the production street network moves by default')
  await shot('studio-dark')
  await click('settings')
  await shot('settings-dark')
  await slider('intensity').press('Home')
  assert.equal(
    await page.locator('.scene-ab canvas').evaluate((el) => getComputedStyle(el).opacity),
    '0',
  )
  await checkMotion(false, 'zero intensity stops painting')
  await click('motion-reset')
  await checkMotion(true, 'resetting zero intensity restarts playback')
  await page.keyboard.press('Escape')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await page.waitForSelector('.scene-ab canvas')
  await checkMotion(false, 'reduced motion initially freezes the street network')
  await click('settings')
  assert.equal(await get('motion').getAttribute('aria-checked'), 'false')
  await shot('settings-reduced')
  await click('motion')
  await page.keyboard.press('Escape')
  await checkMotion(true, 'an explicit play request works with reduced motion')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await click('theme')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
  await shot('studio')
  await click('settings')
  assert.deepEqual(await motionValues(), motionDefaults)
  assert.equal(await get('motion').getAttribute('aria-checked'), 'true')
  await shot('settings-light')
  await slider('speed').press('ArrowRight')
  await slider('intensity').press('ArrowLeft')
  await click('motion')
  assert.equal(await get('motion').getAttribute('aria-checked'), 'false')
  assert.equal(
    await page.locator('.scene-ab canvas').evaluate((el) => getComputedStyle(el).opacity),
    '0.67',
  )
  await checkMotion(false, 'the animation switch pauses motion')
  const paused = await scene()
  await slider('links').press('Home')
  assert.deepEqual(await motionValues(), ['67', '1.25', '0'])
  assert.ok((await scene()) !== paused, 'link density updates even while paused')
  assert.ok((await paper()) === initial, 'the background controls never change the exported artwork')
  await click('mount')
  assert.equal(await page.locator('.print-mount.mounted').count(), 0)
  assert.ok((await paper()) === initial, 'backing is independent of the print surface')
  await click('mount')
  await click('about')
  await page.getByText('Turn places into keepsakes.', { exact: true }).waitFor()
  assert.match(await page.locator('dialog[open] pre').textContent(), /Copyright \(c\) 2026 Chi-An-Chen/)
  await page.locator('details:has([data-id="street-data"]) summary').click()
  const download = page.waitForEvent('download')
  await click('street-data')
  const geo = JSON.parse(await readFile(await (await download).path(), 'utf-8'))
  assert.equal(geo.licenseUrl, 'https://opendatacommons.org/licenses/odbl/1-0/')
  assert.ok(geo.source.includes('OpenStreetMap'))
  const { source, license, licenseUrl, date, ...layers } = geo
  const published = async (name) => JSON.parse(await readFile('src/data/' + name + '.json', 'utf-8'))
  assert.ok(
    JSON.stringify(layers) ===
      JSON.stringify({ ...(await published('map')), ...(await published('routes')) }),
    'street download contains only the public example',
  )
  await page.keyboard.press('Escape')
  await page.locator('dialog[open]').waitFor({ state: 'hidden' })
  await click('theme')
  await click('language')
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  assert.ok((await page.locator('.field.from').innerText()).includes('Zhongshan'))
  assert.ok((await paper()) === initial, 'theme and language should not recolor the poster')
  await shot('english')
  await click('via')
  await shot('choose-stop')
  await page.keyboard.press('Escape')
  await click('custom-ink')
  await get('custom-hex').fill('zzz')
  assert.ok(await get('custom-done').isDisabled())
  await get('custom-hex').fill('#945388')
  assert.equal(await get('custom-color').inputValue(), '#945388')
  assert.ok((await paper()) !== initial)
  await shot('ink')
  await get('custom-hex').fill('#fee')
  await get('custom-hex').press('Enter')
  await shot('pale')
  await click('rhythm')
  assert.equal(
    await page
      .locator('.paper canvas')
      .evaluate((c) => c.getContext('2d').getImageData(5, 5, 1, 1).data.slice(0, 3).join(',')),
    '255,238,238',
  )
  await click('geometry')
  await click('custom-ink')
  await get('custom-hex').fill('187C70')
  await click('custom-done')
  assert.equal(await page.locator('.navigate').getAttribute('href'), nav)
  await page.reload()
  await page.waitForSelector('.inspector .download:enabled')
  const storage = await page.evaluate(() => {
    try {
      return localStorage.getItem('routeprint.lang')
    } catch {
      return null
    }
  })
  if (storage !== null) {
    assert.equal(await page.locator('html').getAttribute('lang'), 'en')
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
    await checkMotion(false, 'pause persists after reload')
    await click('settings')
    assert.equal(await get('motion').getAttribute('aria-checked'), 'false')
    assert.deepEqual(await motionValues(), ['67', '1.25', '0'])
    await click('motion')
    await click('motion-reset')
    assert.deepEqual(await motionValues(), motionDefaults)
    await page.keyboard.press('Escape')
    await checkMotion(true, 'resuming and resetting restore animation')
    await click('custom-ink')
    assert.equal((await get('custom-hex').inputValue()).toUpperCase(), '#187C70')
    await click('custom-reset')
    await click('custom-done')
    await click('theme')
    await page.reload()
    await page.waitForSelector('.inspector .download:enabled')
    assert.equal(
      await page.locator('html').getAttribute('data-theme'),
      'light',
      'explicit light theme persists',
    )
    await click('theme')
  }
  if ((await page.locator('html').getAttribute('lang')) !== 'en') await click('language')
  await widths([1440, 1090, 1024, 851, 850, 768, 521, 430, 390, 375, 320])
  await click('settings')
  assert.match(await page.locator('dialog').innerText(), /speed/i)
  assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await slider('speed').press('End')
  assert.equal(await slider('speed').inputValue(), '2')
  await click('motion-reset')
  assert.deepEqual(await motionValues(), motionDefaults)
  await shot('settings-mobile')
  await page.keyboard.press('Escape')
  await page.locator('.mobile-tabs button:last-child').click()
  await click('custom-ink')
  await shot('mobile-ink')
  await page.keyboard.press('Escape')
  await click('adjust')
  await shot('narrow-layers')
  await page.setViewportSize({ width: 1440, height: 900 })
  await open('dist/demo/index.html')
  if ((await page.locator('html').getAttribute('data-theme')) !== 'dark') await click('theme')
  if ((await page.locator('html').getAttribute('lang')) !== 'zh-Hant-TW') await click('language')
  const original = await paper()
  const bg = (key) => page.locator('[data-bg="' + key + '"]').click()
  assert.equal(await page.locator('[data-bg="ab"]').getAttribute('aria-pressed'), 'true')
  for (const key of ['ab', 'a', 'b', 'c']) {
    await bg(key)
    await page.waitForTimeout(260)
    const prev = await scene()
    await page.waitForTimeout(320)
    assert.ok((await scene()) !== prev, key + ' moves')
    await shot('dark-' + key)
    await click('pause')
    const still = await scene()
    await page.waitForTimeout(210)
    assert.ok((await scene()) === still, key + ' pauses')
    if (key === 'ab') {
      await click('tune')
      const links = page.locator('[data-control=links]')
      await links.press('Home')
      assert.equal(await links.inputValue(), '0')
      assert.ok((await scene()) !== still, 'link strength redraws a paused scene')
      await shot('no-links')
      await page.locator('.demo-tuning .row button').first().click()
      assert.equal(await links.inputValue(), '55')
      assert.ok((await scene()) === still, 'reset restores the same frame')
      await page.keyboard.press('Escape')
    }
    await click('pause')
    await click('theme')
    await page.waitForTimeout(240)
    await shot('light-' + key)
    assert.ok((await paper()) === original, key + ' does not touch poster')
    await click('theme')
  }
  await bg('a')
  await click('tune')
  await page.locator('input[data-control=speed]').press('ArrowRight')
  assert.equal(await page.locator('input[data-control=speed]').inputValue(), '1.25')
  await shot('controls')
  await page.keyboard.press('Escape')
  await bg('still')
  assert.equal(await page.locator('.motion').count(), 0)
  await bg('ab')
  await page.setViewportSize({ width: 722, height: 917 })
  await page.waitForTimeout(260)
  await shot('user-size')
  await click('language')
  await widths([1440, 1111, 1080, 1024, 950, 921, 900, 851, 768, 520, 466, 412, 390, 375, 320])
  await shot('tiny-demo')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('mobile-demo')
  await click('tune')
  await shot('mobile-tuning')
  await page.keyboard.press('Escape')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForTimeout(200)
  const reduced = await scene()
  await page.waitForTimeout(280)
  assert.ok((await scene()) === reduced, 'respect reduced motion')
  assert.deepEqual(errors, [])
  console.log(
    'Passed appearance, offline and all four background trials. Storage available:',
    storage !== null,
  )
} finally {
  await browser.close()
}
