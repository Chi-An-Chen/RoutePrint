// Publish exactly two entry pages and their fixed, fingerprinted CSS and JS.
// The development tree, host database, Timeline exports and .env stay off Pages.
import { strict as assert } from 'node:assert'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'

const root = resolve('dist-pages')
const files = []
for (const item of await readdir(root, { recursive: true, withFileTypes: true })) {
  assert.ok(!item.isSymbolicLink(), 'No symlinks in a public build')
  if (item.isDirectory()) continue
  assert.ok(item.isFile())
  files.push(relative(root, join(item.parentPath, item.name)).replaceAll('\\', '/'))
}
const expected = []
for (const prefix of ['', 'timeline/']) {
  const path = prefix + 'index.html'
  const html = await readFile(join(root, path), 'utf8')
  assert.match(html, /connect-src 'none'/)
  assert.match(html, /script-src 'self'/)
  assert.match(html, /name="referrer" content="no-referrer"/)
  expected.push(path)
  const assets = [...html.matchAll(/(?:src|href)="\.\/(assets\/[-_a-zA-Z0-9]+\.(?:js|css))"/g)].map(
    (m) => m[1],
  )
  assert.deepEqual(assets.map((a) => a.split('.').pop()).sort(), ['css', 'js'])
  for (const asset of assets) {
    expected.push(prefix + asset)
    const code = await readFile(join(root, prefix, asset), 'utf8')
    assert.ok(
      !code.includes('/api/') && !code.includes('GEOAPIFY_API_KEY'),
      'Self-host interface in ' + asset,
    )
    if (asset.endsWith('.js')) {
      assert.ok(
        code.includes('MIT License') && code.includes('openstreetmap.org/copyright'),
        'Missing attributions',
      )
      assert.ok(code.includes('EOxCloudless') === !!prefix, 'Only Timeline should load the atlas')
    }
  }
}
assert.deepEqual(files.filter((f) => f !== '.nojekyll').sort(), expected.sort())
await writeFile(join(root, '.nojekyll'), '')
console.log('Static release checked. Two entries, four local assets and .nojekyll.')
