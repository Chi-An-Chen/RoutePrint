import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const offline =
  "default-src 'none'; connect-src 'none'; worker-src blob: data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; media-src blob:; base-uri 'none'; form-action 'none'"
const sitePolicy =
  "default-src 'none'; connect-src 'none'; worker-src blob: data:; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src data:; img-src data: blob:; media-src blob:; base-uri 'none'; form-action 'none'"

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages' || mode === 'pages-timeline'
  const timeline = mode === 'timeline' || mode === 'pages-timeline'
  const output = pages ? 'dist-pages' : 'dist'
  const description = timeline
    ? 'Replay a journey on a map, create monthly prints or save a 30-second recap. Timeline files stay on your device.'
    : 'Create a walking poster from six places in Taipei. Choose a walk, add a detour and save your print.'
  return {
    base: './',
    // A static release has no host environment or arbitrary passthrough files.
    envDir: pages ? false : undefined,
    publicDir: pages ? false : undefined,
    plugins: [
      (timeline || pages) && {
        name: 'routeprint-entry',
        transformIndexHtml: {
          order: 'pre' as const,
          handler(html: string) {
            if (timeline) {
              html = html
                .replace('/src/main.tsx', '/src/timeline/main.tsx')
                .replace('Routeprint · 台北散步海報', 'Timeline · Routeprint')
            }
            if (pages) {
              // The module is deferred, so show the title while the fixed map data loads.
              html = html.replace(
                '<div id="root"></div>',
                `<div id="root">
      <div role="status" class="site-loading" lang="en">
        <strong>${timeline ? 'Timeline' : 'Routeprint'}</strong>
        <span>載入中 · Loading</span>
        <noscript>請啟用 JavaScript。 Enable JavaScript to use Routeprint.</noscript>
      </div>
    </div>`,
              )
            }
            return html.replace(
              '<meta charset="UTF-8" />',
              `<meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${pages ? sitePolicy : offline}" />
    <meta name="referrer" content="no-referrer" />
    <meta name="description" content="${description}" />`,
            )
          },
        },
      },
      !pages && viteSingleFile(),
    ],
    server: { proxy: { '/api': 'http://127.0.0.1:4174' } },
    build: {
      outDir: timeline ? output + '/timeline' : mode === 'demo' ? 'dist/demo' : output,
      target: 'es2022',
      cssCodeSplit: false,
      reportCompressedSize: false,
      ...(pages && {
        // Only the entry script and stylesheet are requested. No map tiles,
        // external fonts or lazy chunks may depend on a user's selection.
        // Account for the bundled public geography in each entry's size budget.
        chunkSizeWarningLimit: timeline ? 19000 : 2200,
        assetsInlineLimit: () => true,
        modulePreload: false,
        rolldownOptions: { output: { codeSplitting: false } },
      }),
    },
  }
})
