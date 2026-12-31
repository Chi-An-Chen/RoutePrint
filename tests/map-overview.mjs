// Inspect the label pixels in the exact drawing path used for preview and PNG export.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright-core'
const captures = process.env.CAPTURES
if (captures) await mkdir(captures, { recursive: true })
const browser =
  process.env.ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    offline: true,
    reducedMotion: 'reduce',
    acceptDownloads: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const prototype = CanvasRenderingContext2D.prototype
    const clear = prototype.drawImage,
      text = prototype.fillText
    window.lastLabels = []
    prototype.drawImage = function (...args) {
      if (this.canvas.width === 1080 && this.canvas.height === 1920) window.lastLabels = []
      return clear.apply(this, args)
    }
    prototype.fillText = function (...args) {
      const [s, x, y, max] = args
      if (
        this.canvas.width === 1080 &&
        this.canvas.height === 1920 &&
        y >= 260 &&
        y < 1550 &&
        this.globalAlpha > 0.3
      ) {
        const m = this.measureText(s)
        const factor = max ? Math.min(1, max / m.width) : 1
        const rect = {
          name: s,
          left: x - m.actualBoundingBoxLeft * factor,
          right: x + m.actualBoundingBoxRight * factor,
          top: y - m.actualBoundingBoxAscent,
          bottom: y + m.actualBoundingBoxDescent,
          priority: this.fillStyle === '#ffdfaa',
        }
        window.lastLabels.push(rect)
      }
      return text.apply(this, args)
    }
  })
  const get = (id) => page.locator('[data-id="' + id + '"]')
  await page.goto(pathToFileURL(resolve('dist/timeline/index.html')).href)
  await get('sample').click()
  await get('end').click()
  await page.evaluate(() => document.fonts.ready)
  for (const lang of ['zh', 'en']) {
    if (lang === 'en') await get('language').click()
    for (const style of ['full', 'outline', 'blocks']) {
      await get(style).click()
      await page.waitForFunction(() => window.lastLabels.some((l) => l.priority))
      const preview = await page.evaluate(() => window.lastLabels)
      const download = page.waitForEvent('download')
      await get('save-print').click()
      const file = await download
      if (captures) await file.saveAs(resolve(captures, 'overview-' + lang + '-' + style + '.png'))
      const labels = await page.evaluate(() => window.lastLabels)
      assert.deepEqual(preview, labels)
      const names = labels.filter((r) => r.priority).map((r) => r.name)
      assert.ok(names.length >= 3, lang + ' ' + style + ' has destinations')
      assert.equal(new Set(names).size, names.length, 'deduplicated destinations')
      for (let i = 0; i < labels.length; i++) {
        const a = labels[i]
        assert.ok(a.left >= 0 && a.right <= 1080)
        for (const b of labels.slice(i + 1)) {
          const gap = Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom)
          assert.ok(gap >= 4, lang + ' ' + style + ' conflict ' + a.name + ' and ' + b.name + ' ' + gap)
        }
      }
      console.log(lang, style, 'clear', names.length, 'priority /', labels.length, 'total')
    }
  }
  await get('info').click()
  assert.match(
    await page.locator('.timeline-help pre').textContent(),
    /Copyright \(c\) 2026 Chi-An-Chen/,
  )
  const dataDownload = page.waitForEvent('download')
  await get('atlas').click()
  const content = JSON.parse(await readFile(await (await dataDownload).path(), 'utf-8'))
  assert.deepEqual(Object.keys(content).sort(), [
    'attribution',
    'blocks',
    'license',
    'licenseUrl',
    'rail',
    'taiwan',
  ])
  assert.equal(content.licenseUrl, 'https://opendatacommons.org/licenses/odbl/1-0/')
  for (const name of ['taiwan', 'blocks', 'rail']) {
    const reference = JSON.parse(await readFile('src/timeline/data/' + name + '.json', 'utf-8'))
    assert.ok(
      JSON.stringify(content[name]) === JSON.stringify(reference),
      'only public geography in ' + name,
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
