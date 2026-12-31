// Exercises the built, offline file exactly as a recipient opens it.
import { chromium, webkit } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
const screenshots = process.env.CAPTURES
const isWebKit = process.env.ENGINE === 'webkit'
const browser = isWebKit ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const errors = [],
  remote = []
if (screenshots) await mkdir(screenshots, { recursive: true })
const url = pathToFileURL(resolve('dist/index.html')).href
const page = await browser.newPage({
  viewport: { width: 1420, height: 900 },
  acceptDownloads: true,
  reducedMotion: 'reduce',
})
page.setDefaultTimeout(7000)
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) remote.push(r.url())
})
const target = (s) => page.locator(s)
const click = (s) => target(s).first().click()
const capture = async (id) => {
  if (screenshots) await page.screenshot({ path: join(screenshots, id + '.png'), fullPage: true })
}
async function metrics(mobile) {
  const stats = await page.evaluate((mobile) => {
    const read = (s) => {
      const el = document.querySelector(s),
        r = el.getBoundingClientRect(),
        c = getComputedStyle(el)
      return {
        x: r.left,
        y: r.top,
        r: parseFloat(c.borderTopLeftRadius),
        b: r.bottom,
        br: parseFloat(c.borderBottomLeftRadius),
      }
    }
    const corner = (outer, inner, bottom = false) => {
      const a = read(outer),
        b = read(inner)
      return bottom
        ? [a.x + a.br - b.x - b.br, a.b - a.br - b.b + b.br]
        : [a.x + a.r - b.x - b.r, a.y + a.r - b.y - b.r]
    }
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      offsets: [
        ...corner('.print-mount', '.paper'),
        ...corner('.print-mount', '.paper', true),
        ...corner('.tools', '.tools button'),
        ...corner('.preview-tools', '.preview-tools button'),
        ...corner('.inspector', mobile ? '.mobile-tabs' : '.inspector>.download', !mobile),
        ...corner(mobile ? '.mobile-tabs' : '.seg', mobile ? '.mobile-tabs button' : '.indicator'),
      ],
      styles: [read('.inspector').r, read('.route-fields').r, read('.seg .indicator').r],
    }
  }, mobile)
  assert.ok(stats.overflow <= 1, JSON.stringify(stats))
  assert.ok(
    stats.offsets.every((n) => Math.abs(n) <= 0.51),
    JSON.stringify(stats),
  )
  assert.deepEqual(stats.styles, [20, 10, 6])
  return stats
}
try {
  await page.goto(url)
  await page.waitForSelector('.inspector .download:enabled')
  await page.evaluate(() => document.fonts.ready)
  const readPNG = () => target('.paper canvas:first-child').evaluate((c) => c.toDataURL())
  const first = await readPNG()
  assert.ok(first.length > 200000, 'visible, nonempty poster')
  await capture('desktop')
  assert.match(await target('.facts').innerText(), /702/)
  const nextPNG = async () => {
    const event = page.waitForEvent('download')
    await click('.inspector>.download')
    return await event
  }
  const readIllustration = () => target('.paper canvas:first-child').evaluate((c) => c.toDataURL())
  const variants = new Set([first])
  for (const title of ['路網', '街區', '完整']) {
    await click('[data-level="' + title + '"]')
    variants.add(await readIllustration())
    assert.equal(await target('[data-level="' + title + '"]').getAttribute('aria-pressed'), 'true')
  }
  assert.equal(variants.size, 4)
  await click('[data-id=adjust]')
  await capture('layers')
  for (const layer of ['buildings', 'terrain', 'streets', 'places', 'roads', 'text']) {
    const before = await readIllustration()
    await click('[data-layer=' + layer + ']')
    assert.ok(before !== (await readIllustration()), layer + ' visibility')
  }
  if (screenshots) await (await nextPNG()).saveAs(join(screenshots, 'line-only.png'))
  await click('[data-layer=text]')
  assert.ok(first === (await readIllustration()), 'all map layers off matches minimal')
  await click('[data-id=adjust]')
  await click('[data-id=contour]')
  assert.equal(await target('[data-level="街區"]').getAttribute('aria-pressed'), 'true')
  await click('[data-level="完整"]')
  const detailed = await readIllustration()
  await click('[data-id=geometry]')
  assert.ok(first === (await readIllustration()), 'independent layers per mode')
  await click('[data-id=contour]')
  assert.ok(detailed === (await readIllustration()))
  if (screenshots) await (await nextPNG()).saveAs(join(screenshots, 'full-city.png'))
  await click('[data-id=geometry]')
  await click('.remove')
  assert.match(await target('.facts').innerText(), /591/)
  assert.ok(!new URL(await target('.navigate').getAttribute('href')).searchParams.has('waypoints'))
  await click('[data-id="via"]')
  await click('[data-place="chifeng"]')
  const maps = new URL(await target('.navigate').getAttribute('href'))
  assert.equal(maps.searchParams.get('waypoints'), '25.054877,121.519612')
  await click('.swap')
  assert.equal(
    new URL(await target('.navigate').getAttribute('href')).searchParams.get('destination'),
    maps.searchParams.get('origin'),
  )
  await click('.field.from')
  assert.ok(await target('[data-place="zhongshan"]').isDisabled())
  await click('[data-place="moca"]')
  await click('.field.to')
  await click('[data-place="ningxia"]')
  await click('[data-id="rhythm"]')
  for (const color of ['炭黑', '深綠', '鈷藍', '朱紅']) {
    const before = await readPNG()
    await click('.palette button[aria-label="' + color + '"]')
    assert.notEqual(before === (await readPNG()), true)
  }
  await click('[data-id="caption"]')
  await target('dialog input').fill('午後，繞進赤峰街。')
  await click('dialog .primary')
  await capture('alternate')
  await click('.reset')
  assert.ok(first === (await readPNG()), 'reset is deterministic')
  await target('.paper canvas:first-child').hover()
  await page.mouse.down()
  await page.waitForTimeout(100)
  assert.ok(await target('.street-overlay').isVisible(), 'press overlay')
  await page.mouse.up()
  await page.waitForTimeout(100)
  assert.ok(!(await target('.street-overlay').count()), 'release overlay')
  await click('[data-id="streets"]')
  assert.ok(first !== (await target('.street-overlay').evaluate((c) => c.toDataURL())))
  await click('[aria-label="放大預覽"]')
  assert.ok(
    (await target('dialog canvas').evaluate((c) => c.toDataURL())) === first,
    'print preview excludes overlays',
  )
  await click('dialog .magnifier button')
  assert.equal((await target('dialog canvas').boundingBox()).width, 1080)
  await page.keyboard.press('Escape')
  await page.waitForSelector('dialog', { state: 'detached' })
  const receive = page.waitForEvent('download')
  await click('.inspector>.download')
  const file = await receive
  const png = await readFile(await file.path())
  assert.equal(png.readUInt32BE(16), 1080)
  assert.equal(png.readUInt32BE(20), 1350)
  // toBlob and toDataURL can use different deflate settings. Compare decoded pixels.
  const pixelDiff = await page.evaluate(
    async ([a, b]) => {
      async function read(src) {
        const i = new Image()
        i.src = src
        await i.decode()
        const c = document.createElement('canvas')
        c.width = 1080
        c.height = 1350
        const ctx = c.getContext('2d')
        ctx.drawImage(i, 0, 0)
        return ctx.getImageData(0, 0, 1080, 1350).data
      }
      const [left, right] = await Promise.all([read(a), read(b)])
      let count = 0
      for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) count++
      return count
    },
    [first, 'data:image/png;base64,' + png.toString('base64')],
  )
  assert.equal(pixelDiff, 0, 'export matches print, including during street view')
  if (screenshots) await file.saveAs(join(screenshots, 'default-poster.png'))
  await click('[data-id="share"]')
  assert.equal(await target('dialog textarea').inputValue(), maps.href)
  await click('dialog .sheet-head button')
  await click('[data-id="settings"]')
  await click('dialog [data-id="solid"]')
  assert.ok(await target('.solid').isVisible())
  await click('dialog [data-id="solid"]')
  await click('dialog .sheet-head button')
  await click('.reset')
  await page.waitForTimeout(2500)
  for (const [width, height] of [
    [1440, 900],
    [1024, 740],
    [851, 840],
    [768, 1024],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    const mobile = width <= 850
    const stats = await metrics(mobile)
    console.log(width + 'px max center offset', Math.max(...stats.offsets.map(Math.abs)))
    if (width === 390) {
      await capture('mobile')
      await click('.mobile-tabs button:last-child')
      await click('[data-id="rhythm"]')
      await click('[data-level="路網"]')
      await click('[aria-label="深綠"]')
      assert.ok(await target('.palette [aria-label="深綠"][aria-pressed=true]').isVisible())
      await capture('mobile-styles')
      await click('.mobile-tabs button:first-child')
      await click('.field.from')
      await click('[data-place="ningxia"]')
      assert.ok((await target('.field.from').innerText()).includes('寧夏夜市'))
    }
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
  console.log(isWebKit ? 'WebKit' : 'Chrome', 'passed offline UI and PNG checks.')
} finally {
  await browser.close()
}
