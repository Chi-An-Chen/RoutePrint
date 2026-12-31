// A private export is generated on a separate canvas, never on a remote service.
type Options = {
  duration: number
  draw: (canvas: HTMLCanvasElement, time: number) => void
  progress: (fraction: number) => void
  signal: AbortSignal
}
type Movie = { blob: Blob; ext: 'mp4' | 'webm' }
type Bytes = Uint8Array<ArrayBuffer>
const fps = 30
const codecs = ['video/mp4;codecs=avc1.42E028', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm']
const hasEncoder = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'
function canRecord() {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype
  )
}
export function supportsVideo(): boolean {
  return hasEncoder() || (canRecord() && codecs.some((mime) => MediaRecorder.isTypeSupported(mime)))
}

// Single-track ISO BMFF, one contiguous chunk of AVC samples. No audio, location,
// creation time, filenames, free-form metadata or source JSON. Baseline AVC has
// no reordered pictures, so presentation and decode times use the same clock.
function words(ns: number[], width = 4) {
  const bytes = new Uint8Array(ns.length * width)
  const view = new DataView(bytes.buffer)
  ns.forEach((n, i) => (width === 4 ? view.setUint32(i * 4, n) : view.setUint16(i * 2, n)))
  return bytes
}
const ascii = (s: string) => new TextEncoder().encode(s)
function box(name: string, ...parts: Bytes[]) {
  const bytes = new Uint8Array(8 + parts.reduce((n, p) => n + p.length, 0))
  bytes.set(words([bytes.length]))
  bytes.set(ascii(name), 4)
  let i = 8
  for (const p of parts) {
    bytes.set(p, i)
    i += p.length
  }
  return bytes
}
function mp4(width: number, height: number, avcC: Bytes, frames: Bytes[], sync: number[]): Movie {
  const count = frames.length
  const scale = 90000,
    step = scale / fps,
    duration = count * step
  const ftyp = box('ftyp', ascii('isom'), words([0x200]), ascii('isomiso2avc1mp41'))
  const matrix = words([65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000])
  const clock = words([0, 0, 0, scale, duration])
  const mvhd = box(
    'mvhd',
    clock,
    words([65536, 0x01000000, 0, 0]),
    matrix,
    new Uint8Array(24),
    words([2]),
  )
  const tkhd = box(
    'tkhd',
    words([7, 0, 0, 1, 0, duration, 0, 0, 0, 0]),
    matrix,
    words([width * 65536, height * 65536]),
  )
  const mdhd = box('mdhd', clock, words([0x55c4, 0], 2))
  const hdlr = box('hdlr', words([0, 0]), ascii('vide'), new Uint8Array(13))
  const vmhd = box('vmhd', words([1, 0, 0]))
  const dinf = box('dinf', box('dref', words([0, 1]), box('url ', words([1]))))
  const avc1 = box(
    'avc1',
    words([0, 1, 0, 0, 0, 0]),
    words([width, height], 2),
    words([0x480000, 0x480000, 0]),
    words([1], 2),
    new Uint8Array(32),
    words([24, 65535], 2),
    box('avcC', avcC),
  )
  const stsd = box('stsd', words([0, 1]), avc1)
  const stts = box('stts', words([0, 1, count, step]))
  const stss = box('stss', words([0, sync.length]), words(sync))
  const stsc = box('stsc', words([0, 1, 1, count, 1]))
  const stsz = box('stsz', words([0, 0, count]), words(frames.map((f) => f.length)))
  function metadata(offset: number) {
    const stco = box('stco', words([0, 1, offset]))
    const stbl = box('stbl', stsd, stts, stss, stsc, stsz, stco)
    const minf = box('minf', vmhd, dinf, stbl)
    return box('moov', mvhd, box('trak', tkhd, box('mdia', mdhd, hdlr, minf)))
  }
  const moov = metadata(ftyp.length + metadata(0).length + 8)
  const size = frames.reduce((n, f) => n + f.length, 8)
  if (size + moov.length + ftyp.length >= 2 ** 32) throw new Error('Movie too large')
  const blob = new Blob([ftyp, moov, words([size]), ascii('mdat'), ...frames], { type: 'video/mp4' })
  return { blob, ext: 'mp4' }
}

const cancelled = () => new DOMException('Movie export interrupted', 'AbortError')
function guard(signal: AbortSignal) {
  if (signal.aborted || document.hidden) throw cancelled()
}
function surface(width: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = (width * 16) / 9
  return canvas
}
function output(width: number, draw: Options['draw']) {
  const canvas = surface(width)
  const paper = width === 1080 ? canvas : surface(1080)
  return {
    canvas,
    paint(t: number) {
      draw(paper, t)
      if (paper !== canvas) canvas.getContext('2d')!.drawImage(paper, 0, 0, canvas.width, canvas.height)
    },
    release() {
      canvas.width = paper.width = 0
    },
  }
}

// WebCodecs can run faster or slower than playback while keeping the movie
// frame-exact. Yield and drain the encoder in small batches to bound GPU memory.
async function encode(opts: Options, config: VideoEncoderConfig): Promise<Movie> {
  const { duration, progress, signal } = opts
  const view = output(config.width, opts.draw)
  const frames: Bytes[] = [],
    sync: number[] = []
  let desc: Bytes | undefined,
    failed = false
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      if (chunk.timestamp !== Math.round((frames.length * 1e6) / fps)) failed = true
      const description = meta?.decoderConfig?.description
      if (description) {
        const bytes = ArrayBuffer.isView(description)
          ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
          : new Uint8Array(description)
        if (desc && (bytes.length !== desc.length || bytes.some((b, i) => desc![i] !== b))) failed = true
        desc = bytes.slice()
      }
      const sample = new Uint8Array(chunk.byteLength)
      chunk.copyTo(sample)
      frames.push(sample)
      if (chunk.type === 'key') sync.push(frames.length)
    },
    error() {
      failed = true
    },
  })
  const close = () => {
    if (encoder.state !== 'closed') encoder.close()
  }
  signal.addEventListener('abort', close, { once: true })
  let timeout = 0
  try {
    encoder.configure(config)
    const count = Math.max(2, Math.round(duration * fps))
    for (let i = 0; i < count; i++) {
      guard(signal)
      view.paint(i === count - 1 ? duration : i / fps)
      const frame = new VideoFrame(view.canvas, { timestamp: Math.round((i * 1e6) / fps) })
      try {
        encoder.encode(frame, { keyFrame: i % (2 * fps) === 0 })
      } finally {
        frame.close()
      }
      if ((i + 1) % 10 === 0 || i + 1 === count) {
        timeout = window.setTimeout(close, 15000)
        await encoder.flush()
        window.clearTimeout(timeout)
        if (failed || frames.length !== i + 1) throw new Error('Incomplete frame sequence')
        progress((i + 1) / count)
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
      }
    }
    guard(signal)
    if (!desc?.length || sync[0] !== 1) throw new Error('No AVC decoder configuration')
    return mp4(view.canvas.width, view.canvas.height, desc, frames, sync)
  } finally {
    window.clearTimeout(timeout)
    signal.removeEventListener('abort', close)
    close()
    view.release()
  }
}

async function record(opts: Options, width: number, mime: string): Promise<Movie> {
  const { duration, progress, signal } = opts
  const view = output(width, opts.draw)
  let stream: MediaStream | undefined, recorder: MediaRecorder | undefined
  let raf = 0,
    timer = 0
  let abort: () => void = () => {}
  try {
    view.paint(0)
    stream = view.canvas.captureStream(fps)
    recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: width === 1080 ? 8_000_000 : 4_000_000,
    })
    const rec = recorder
    return await new Promise<Movie>((resolve, reject) => {
      const parts: Blob[] = []
      let finished = false
      abort = () => reject(cancelled())
      signal.addEventListener('abort', abort, { once: true })
      rec.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data)
      }
      rec.onerror = () => reject(new Error('Media recorder failed'))
      rec.onstop = () => {
        if (signal.aborted) return abort()
        if (!finished || !parts.length) return reject(new Error('Incomplete recording'))
        const ext = mime.includes('mp4') ? 'mp4' : 'webm'
        resolve({ ext, blob: new Blob(parts, { type: 'video/' + ext }) })
      }
      timer = window.setTimeout(() => reject(new Error('Recording stalled')), duration * 1000 + 12000)
      rec.start()
      const start = performance.now()
      let last = -1
      function tick(now: number) {
        try {
          guard(signal)
          const t = Math.max(0, (now - start) / 1000)
          if (t >= duration) {
            view.paint(duration)
            progress(1)
            finished = true
            raf = requestAnimationFrame(() => {
              raf = requestAnimationFrame(() => {
                if (rec.state === 'recording') rec.stop()
              })
            })
            return
          }
          const i = Math.floor(t * fps)
          if (i !== last) {
            view.paint(t)
            progress(t / duration)
            last = i
          }
          raf = requestAnimationFrame(tick)
        } catch (e) {
          reject(e)
        }
      }
      raf = requestAnimationFrame(tick)
    })
  } finally {
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
    if (recorder) {
      recorder.onstop = recorder.ondataavailable = recorder.onerror = null
      if (recorder.state !== 'inactive') recorder.stop()
    }
    stream?.getTracks().forEach((track) => track.stop())
    view.release()
  }
}

export async function renderVideo(opts: Options): Promise<Movie> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  const visibility = () => {
    if (document.hidden) abort()
  }
  guard(opts.signal)
  if (!Number.isFinite(opts.duration) || opts.duration <= 0) throw new Error('Invalid timeline duration')
  opts.signal.addEventListener('abort', abort, { once: true })
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', abort)
  const { signal } = controller
  const job = { ...opts, signal }
  try {
    for (const width of [1080, 720]) {
      guard(signal)
      if (hasEncoder()) {
        const config: VideoEncoderConfig = {
          codec: width === 1080 ? 'avc1.42E028' : 'avc1.42E01F',
          width,
          height: (width * 16) / 9,
          bitrate: width === 1080 ? 8_000_000 : 4_000_000,
          framerate: fps,
          avc: { format: 'avc' },
          latencyMode: 'quality',
        }
        try {
          if ((await VideoEncoder.isConfigSupported(config)).supported) {
            guard(signal)
            return await encode(job, config)
          }
        } catch {
          guard(signal)
        }
      }
      if (canRecord()) {
        for (const mime of codecs) {
          if (!MediaRecorder.isTypeSupported(mime)) continue
          try {
            return await record(job, width, mime)
          } catch {
            guard(signal)
          }
        }
      }
    }
    throw new Error('Video encoding unavailable')
  } finally {
    opts.signal.removeEventListener('abort', abort)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', abort)
  }
}
