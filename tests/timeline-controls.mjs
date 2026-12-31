// Exercise real file: pages offline. All published screenshots use fictional journeys.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright-core'

const captures = process.env.CAPTURES
if (captures) await mkdir(captures, { recursive: true })
const browser =
  process.env.ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const phone = { width: 390, height: 844 }
const desktop = { width: 1440, height: 900 }
const page = await browser.newPage({ viewport: phone, reducedMotion: 'reduce', offline: true })
const errors = []
page.setDefaultTimeout(7000)
page.on('pageerror', (e) => errors.push(e.message))
page.on('websocket', () => errors.push('WebSocket'))
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) errors.push('External request')
})
const el = (id) => page.locator('[data-id="' + id + '"]')
const box = (selector) => page.locator(selector).boundingBox()
const focus = () => page.evaluate(() => document.activeElement?.dataset.id)
const keyboard = async (id) => {
  await el(id).focus()
  await page.keyboard.press('Enter')
}
const visible = async (id) => el(id).waitFor({ state: 'visible' })
const hidden = async (id) => el(id).waitFor({ state: 'hidden' })
const active = () => el('scrub').evaluate((s) => [s.valueAsNumber, s.max])
const resize = async (viewport) => {
  await page.setViewportSize(viewport)
  await page.waitForFunction(() => !!document.querySelector('.view-tools') === innerWidth <= 800)
}
const snap = async (id) => {
  if (!captures) return
  await page.mouse.move(0, 0)
  await page.screenshot({ path: join(captures, 'player-' + id + '.png'), animations: 'disabled' })
}
async function checkInset(parent, child, sides = ['top', 'left']) {
  const geometry = await page.evaluate(
    ([parent, child]) => {
      const shape = (selector) => {
        const item = document.querySelector(selector)
        const r = item.getBoundingClientRect()
        return [r.top, r.left, r.bottom, r.right, parseFloat(getComputedStyle(item).borderTopLeftRadius)]
      }
      return [shape(parent), shape(child)]
    },
    [parent, child],
  )
  const [a, b] = geometry
  for (const edge of sides) {
    const index = ['top', 'left', 'bottom', 'right'].indexOf(edge)
    assert.ok(
      Math.abs(Math.abs(a[index] - b[index]) - (a[4] - b[4])) < 0.6,
      parent + ' ' + edge + ' ' + JSON.stringify(geometry),
    )
  }
}
async function verifyBounds() {
  const issues = await page.evaluate(() => {
    const issues = []
    const check = (selector) => {
      for (const node of document.querySelectorAll(selector)) {
        if (!node.getClientRects().length) continue
        const r = node.getBoundingClientRect()
        if (r.left < -0.5 || r.right > innerWidth + 0.5 || node.scrollWidth > node.clientWidth + 1)
          issues.push([
            node.dataset.id || node.className,
            r.left,
            r.right,
            node.clientWidth,
            node.scrollWidth,
          ])
      }
    }
    check(
      '.view-tools button,.timeline-switch button,.quick-options button,.edit-row button,.speed-control,.export-actions button,.transport,.under,.buttons button',
    )
    if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('page')
    return issues
  })
  assert.deepEqual(issues, [], JSON.stringify(page.viewportSize()))
}
async function moveTo(time) {
  await el('scrub').evaluate((slider, time) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, String(time))
    slider.dispatchEvent(new Event('input', { bubbles: true }))
  }, time)
  assert.equal((await active())[0], time)
}
const logos = []
const widths = [
  [320, 568],
  [375, 667],
  [390, 844],
  [414, 896],
  [768, 1024],
  [801, 700],
  [820, 760],
  [960, 780],
  [1024, 768],
  [1440, 900],
]
try {
  await page.goto(pathToFileURL(resolve('dist/timeline/index.html')).href)
  await visible('sample')
  await page.evaluate(() => document.fonts.ready)
  assert.match(await el('sample').innerText(), /查看範例/)
  assert.doesNotMatch(await page.locator('.instructions').innerText(), /開始播放/)
  const before = await box('.paper')
  const anchor = await box('.timeline-switch')
  assert.ok(before.width >= 235)
  await keyboard('sample')
  await visible('scrub')
  await page.waitForFunction(() => document.activeElement?.dataset.id === 'toggle')
  assert.match(await page.locator('.sr-only[role=status]').innerText(), /範例已載入/)
  assert.equal(await el('toggle').getAttribute('data-playing'), 'false')
  assert.deepEqual(await box('.paper'), before)
  await checkInset('.print-mount', '.paper', ['top', 'left', 'bottom', 'right'])
  await checkInset('.timeline-switch', '[data-id=map]')
  await hidden('day')
  await hidden('blocks')
  await el('recap').click()
  await keyboard('dates')
  await visible('day')
  await el('day').selectOption('range')
  await el('from').fill('2026-03-14')
  await el('to').fill('2026-06-21')
  await checkInset('.options-sheet', '[data-id=dismiss-options]', ['top', 'right'])
  await el('apply-range').click()
  await hidden('day')
  assert.match(await el('dates').getAttribute('aria-label'), /2026-03-14.*2026-06-21/)
  assert.ok(await page.locator('.sample-flag').isVisible())
  assert.match(await page.locator('.sharing').innerText(), /倍速.*行蹤/)
  assert.deepEqual(await box('.paper'), before)
  await moveTo(3.05)
  await snap('phone')
  const chosen = await active()
  assert.deepEqual(chosen, [3.05, '30'])
  await keyboard('dates')
  await visible('from')
  await checkInset('.options-sheet', '[data-id=apply-range]', ['bottom', 'left', 'right'])
  await snap('dates')
  await el('from').fill('2026-03-15')
  await el('to').fill('2026-03-15')
  // A reversed range must never replace the previously applied selection.
  await el('from').fill('2026-03-16')
  assert.ok(await el('apply-range').isDisabled())
  await page.keyboard.press('Escape')
  await hidden('from')
  assert.equal(await focus(), 'dates')
  assert.deepEqual(await active(), chosen)
  assert.ok(await el('save-print').isEnabled())
  await keyboard('layers')
  await visible('blocks')
  await snap('layers')
  await el('blocks').click()
  await hidden('blocks')
  assert.match(await el('layers').innerText(), /地塊/)
  assert.deepEqual(await active(), chosen)
  await el('layers').click()
  await el('full').click()
  await keyboard('enlarge')
  await visible('detail')
  const fit = await box('.detail-art canvas')
  assert.ok(fit.width > before.width && fit.height <= phone.height)
  await snap('detail')
  await el('zoom-in').click()
  assert.ok((await box('.detail-art canvas')).width > fit.width)
  await el('zoom-in').click()
  await page.keyboard.press('Escape')
  await hidden('detail')
  assert.equal(await focus(), 'enlarge')
  assert.deepEqual(await active(), chosen)
  await el('prints').click()
  assert.deepEqual(await box('.timeline-switch'), anchor)
  assert.deepEqual(await box('.paper'), before)
  await el('end').click()
  assert.match(await page.locator('.film-title h1').innerText(), /2026.03.*2026.06/)
  await snap('prints')
  await el('map').click()
  assert.deepEqual(await active(), chosen)
  for (const text of ['', '{invalid json', '[]']) {
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(text) })
    await page.locator('.read-error').waitFor()
    assert.deepEqual(await active(), chosen, 'bad replacement must keep the artwork')
    assert.equal(await el('recap').getAttribute('aria-pressed'), 'true')
    assert.ok(await el('save-print').isEnabled())
    await page.locator('.read-error button').click()
  }
  await resize(desktop)
  assert.equal(await el('from').inputValue(), '2026-03-14')
  await snap('desktop')
  await el('to').fill('2026-05-16')
  assert.ok(await el('save-print').isDisabled())
  await resize(phone)
  await visible('dismiss-options')
  assert.equal(await el('to').inputValue(), '2026-05-16')
  await el('dismiss-options').click()
  assert.ok(await el('save-print').isEnabled())
  assert.deepEqual(await active(), chosen)
  for (const [width, height] of widths) {
    await resize({ width, height })
    logos.push(await box('.mast .brand'))
    await verifyBounds()
    if (width <= 800) {
      const row = await box('.export-actions')
      assert.ok(row.y + row.height <= height, 'saves visible at ' + width)
    }
    await el('language').click()
    await verifyBounds()
    await el('language').click()
  }
  await el('theme').click()
  await el('language').click()
  await snap('desktop-light')
  await resize(phone)
  await snap('phone-light')
  await keyboard('clear')
  await visible('sample')
  assert.equal(await focus(), 'choose')
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await page.locator('.swap').waitFor()
  await page.evaluate(() => document.fonts.ready)
  for (const [i, [width, height]] of widths.entries()) {
    await page.setViewportSize({ width, height })
    const center = async (selector) => {
      const b = await box(selector)
      return b.x + b.width / 2
    }
    assert.ok(
      Math.abs((await center('.swap')) - (await center('.remove'))) < 0.5,
      'trailing actions at ' + width,
    )
    const brand = await box('.mast .brand')
    assert.equal(brand.x, logos[i].x)
    assert.ok(Math.abs(brand.width - logos[i].width) < 0.5, 'brand at ' + width)
  }
  assert.deepEqual(errors, [])
  console.log(
    'Mobile preview, sheets, keyboard, recovery, mode switch, compact export, logo and action alignment passed.',
    before.width,
    'px',
  )
} finally {
  await browser.close()
}
