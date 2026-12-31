// Default to a loopback server with the same path prefix as project Pages.
// PAGES_URL can point at the live release. Only the two HTML pages and their
// static resources are allowed, even when the test imports a fictional trip.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { chromium, webkit } from 'playwright-core'

const dir = process.env.CAPTURES
if (dir) await mkdir(dir, { recursive: true })
const live = process.env.PAGES_URL
const base = '/Routeprint-public/'
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const relative = path.slice(base.length)
  if (path.startsWith(base) && /^(?:timeline\/)?(?:assets\/[a-zA-Z0-9_-]+\.(css|js))?$/.test(relative)) {
    const file = relative.endsWith('/') || !relative ? relative + 'index.html' : relative
    try {
      const bytes = await readFile(join('dist-pages', file))
      res.writeHead(200, {
        'Content-Type': {
          '.html': 'text/html; charset=utf-8',
          '.css': 'text/css',
          '.js': 'text/javascript',
        }[extname(file)],
      })
      res.end(bytes)
      return
    } catch {
      /* Report missing files as 404s. */
    }
  }
  res.writeHead(404).end()
})
if (!live) await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
const site = new URL(live || 'http://127.0.0.1:' + server.address().port + base)
assert.ok(site.pathname.endsWith('/'))
const browser =
  process.env.ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const desktop = { width: 1440, height: 900 }
const phone = { width: 390, height: 844 }
const page = await browser.newPage({
  viewport: desktop,
  acceptDownloads: true,
  locale: 'en-US',
  reducedMotion: 'no-preference',
  serviceWorkers: 'block',
})
const errors = [],
  requests = []
page.setDefaultTimeout(live ? 45000 : 10000)
page.on('pageerror', (err) => errors.push(err.message))
page.on('websocket', () => errors.push('WebSocket'))
page.on('response', (r) => {
  if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + new URL(r.url()).pathname)
})
await page.addInitScript(() => {
  window.blocks = []
  document.addEventListener('securitypolicyviolation', (e) => window.blocks.push(e.effectiveDirective))
})
await page.context().route(/^https?:/, (route) => {
  const req = route.request()
  const u = new URL(req.url())
  const file = u.pathname.slice(site.pathname.length)
  if (
    u.origin !== site.origin ||
    !u.pathname.startsWith(site.pathname) ||
    req.method() !== 'GET' ||
    !/^(?:timeline\/)?(?:assets\/[a-zA-Z0-9_-]+\.(?:css|js))?$/.test(file) ||
    [...u.searchParams.keys()].some((k) => !['lang', 'theme'].includes(k))
  ) {
    errors.push('Unexpected request ' + u.pathname)
    return route.abort()
  }
  requests.push(file)
  return route.continue()
})
const el = (id) => page.locator('[data-id="' + id + '"]')
const click = (id) => el(id).click()
const lang = () => page.locator('html').getAttribute('lang')
const theme = () => page.locator('html').getAttribute('data-theme')
const ready = async (id) => {
  await el(id).waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.deepEqual(errors, [])
}
async function checkPolicy() {
  assert.match(
    await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'),
    /connect-src 'none'/,
  )
  assert.deepEqual(await page.evaluate(() => window.blocks), [])
  assert.deepEqual(errors, [])
}
async function shot(name) {
  if (!dir) return
  await page.mouse.move(2, 1)
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(dir, 'pages-' + name + '.png'), animations: 'disabled' })
}
async function header(mode) {
  for (const width of [
    320, 338, 340, 359, 370, 371, 375, 390, 430, 520, 521, 575, 576, 640, 768, 800, 801, 850, 851, 960,
    980, 981, 1024, 1040, 1041, 1100, 1280, 1440,
  ]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
    await page.waitForFunction(
      () =>
        !document.querySelector('.timeline') ||
        !!document.querySelector('.view-tools') === innerWidth <= 800,
    )
    const bounds = await page.evaluate(() => {
      const mast = document.querySelector('.mast')
      const rects = Array.from(mast.children, (x) => x.getBoundingClientRect()).filter((r) => r.width)
      return {
        width: document.documentElement.scrollWidth,
        left: rects[0].left,
        right: rects.at(-1).right,
        gap: Math.min(...rects.slice(1).map((r, i) => r.left - rects[i].right)),
      }
    })
    assert.ok(
      bounds.width <= width + 1 && bounds.gap >= 3 && bounds.left >= 0 && bounds.right <= width,
      mode + ' ' + width + ' ' + JSON.stringify(bounds),
    )
  }
}
async function download(id) {
  const event = page.waitForEvent('download', { timeout: 120000 })
  await click(id)
  const file = await event
  assert.equal(await file.failure(), null)
  return file
}
async function png(id, height) {
  const file = await download(id)
  const bytes = await readFile(await file.path())
  assert.equal(bytes.readUInt32BE(0), 0x89504e47)
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1080, height])
}
try {
  await page.goto(site.href)
  await ready('go-timeline')
  assert.equal(await lang(), 'zh-Hant-TW')
  assert.equal(await theme(), 'dark')
  assert.ok(!requests.some((r) => r.startsWith('timeline/')))
  await shot('poster-zh')
  await header('poster zh')
  await click('language')
  assert.equal(await lang(), 'en')
  await header('poster en')
  await shot('poster-en')
  await page.setViewportSize(phone)
  await shot('poster-phone')
  await page.setViewportSize(desktop)
  await click('from')
  assert.equal(await page.locator('[data-place]').count(), 6)
  assert.equal(await el('search').count(), 0)
  await page.locator('[data-place=moca]').click()
  await page.locator('dialog[open]').waitFor({ state: 'hidden' })
  assert.notEqual(await el('from').locator('strong').innerText(), 'Zhongshan')
  await click('rhythm')
  await png('save', 1350)
  await click('theme')
  await checkPolicy()
  await click('go-timeline')
  await ready('sample')
  assert.ok(page.url().startsWith(site.href + 'timeline/'))
  assert.equal(await lang(), 'en')
  assert.equal(await theme(), 'light')
  await header('timeline en')
  await click('theme')
  await shot('timeline-en')
  await click('language')
  await header('timeline zh')
  await shot('timeline-zh')
  const loaded = requests.length
  await click('sample')
  await click('recap')
  await page.waitForFunction(() => document.querySelector('[data-id=scrub]')?.valueAsNumber > 0.3)
  await click('toggle')
  assert.equal(await el('scrub').getAttribute('max'), '30')
  await el('speed').selectOption('1.5')
  await click('outline')
  await click('full')
  await png('save-print', 1920)
  await page.setViewportSize(phone)
  await click('dates')
  await el('day').selectOption('range')
  await el('to').fill('2026-06-21')
  await click('apply-range')
  await page.waitForFunction(() => document.querySelector('[data-id=scrub]').valueAsNumber > 1.6)
  await click('toggle')
  await shot('timeline-phone')
  await click('layers')
  await click('blocks')
  await click('prints')
  assert.equal(new URL(page.url()).hash, '#prints')
  await click('end')
  await png('save-print', 1920)
  await click('map')
  assert.equal(await el('recap').getAttribute('aria-pressed'), 'true')
  assert.equal(requests.length, loaded)
  if (process.env.TEST_MOVIE) {
    const file = await download('save-film')
    assert.match(file.suggestedFilename(), /^Routeprint-Recap-30s\.(mp4|webm)$/)
    if (dir) await file.saveAs(join(dir, 'pages-' + file.suggestedFilename()))
  }
  await checkPolicy()
  await click('go-poster')
  await ready('from')
  assert.equal(await lang(), 'zh-Hant-TW')
  await page.goto(site.href + 'timeline/?lang=en#prints')
  await ready('sample')
  assert.equal(await el('prints').getAttribute('aria-pressed'), 'true')
  await click('map')
  assert.equal(new URL(page.url()).hash, '')
  // A fragment-only navigation keeps the document alive. Its view must
  // still follow the link, including when the browser goes back.
  await page.evaluate(() => {
    location.hash = 'prints'
  })
  await page.locator('[data-id="prints"][aria-pressed="true"]').waitFor()
  await page.goBack()
  await page.locator('[data-id="map"][aria-pressed="true"]').waitFor()
  await checkPolicy()
  const before = requests.length
  const url = page.url()
  const stored = () =>
    page.evaluate(() => [JSON.stringify(localStorage), JSON.stringify(sessionStorage)])
  const original = await stored()
  // Exercise the inline worker and downloads with networking switched off.
  await page.context().setOffline(true)
  const track = [
    {
      startTime: '2026-03-14T14:02:00+08:00',
      endTime: '2026-03-14T14:05:00+08:00',
      timelinePath: [
        { point: 'geo:25.04626,121.51763', durationMinutesOffsetFromStartTime: 0 },
        { point: 'geo:25.05003,121.52009', durationMinutesOffsetFromStartTime: 1 },
        { point: 'geo:25.05371,121.52051', durationMinutesOffsetFromStartTime: 2 },
      ],
    },
  ]
  await page.locator('input[type=file]').setInputFiles({
    name: 'fictional-journey.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(track)),
  })
  await page.waitForFunction(() => document.querySelector('[data-id=scrub]')?.valueAsNumber > 0.2)
  await click('toggle')
  assert.equal(await page.locator('.sample-flag').count(), 0)
  assert.equal(await el('go-poster').getAttribute('target'), '_blank')
  await png('save-print', 1920)
  await click('clear')
  await ready('sample')
  assert.deepEqual(await stored(), original)
  assert.equal(page.url(), url)
  assert.equal(requests.length, before, 'no requests during import, playback or export')
  await checkPolicy()
  console.log(
    'Pages passed',
    site.href,
    requests.length,
    'static GETs. Language, navigation, responsive header, poster, map, recap, prints and offline import/export verified.',
  )
} finally {
  await browser.close()
  server.close()
}
