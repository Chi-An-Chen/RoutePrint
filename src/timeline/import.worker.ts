import { readTimeline } from './model'

// Keep decoding and the parse tree off the UI thread. The owner terminates
// this worker before showing any imported content or an error.
self.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
  try {
    const text = new TextDecoder().decode(data)
    const album = readTimeline(JSON.parse(text.replace(/^\uFEFF/, '')), true)
    self.postMessage({ album })
  } catch (e) {
    const message = e instanceof Error ? e.message : ''
    self.postMessage({
      error: ['format', 'empty', 'span', 'size'].includes(message) ? message : 'invalid',
    })
  }
}
