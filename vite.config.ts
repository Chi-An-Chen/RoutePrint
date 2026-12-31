import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    mode === 'timeline' && {
      name: 'private-timeline-entry',
      transformIndexHtml: {
        order: 'pre' as const,
        handler: (html: string) =>
          html
            .replace('/src/main.tsx', '/src/timeline/main.tsx')
            .replace('Routeprint · 台北散步海報', 'Timeline · Routeprint')
            .replace(
              '<head>',
              `<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; worker-src blob: data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; media-src blob:; base-uri 'none'; form-action 'none'"/>`,
            ),
      },
    },
    viteSingleFile(),
  ],
  server: { proxy: { '/api': 'http://127.0.0.1:4174' } },
  build: {
    outDir: mode === 'timeline' ? 'dist/timeline' : mode === 'demo' ? 'dist/demo' : 'dist',
    target: 'es2022',
    cssCodeSplit: false,
    reportCompressedSize: false,
  },
}))
