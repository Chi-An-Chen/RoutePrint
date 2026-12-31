import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../icons'

export function useMedia(query: string) {
  const [value, setValue] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const media = matchMedia(query)
    const update = () => setValue(matchMedia(query).matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return value
}

function useDialog() {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = ref.current!
    const scroll = document.documentElement.style.overflow
    element.showModal()
    element.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true })
    document.documentElement.style.overflow = 'hidden'
    return () => {
      element.close()
      document.documentElement.style.overflow = scroll
    }
  }, [])
  return ref
}

type SheetProps = { title: string; close: string; onDismiss: () => void; children: ReactNode }
export function OptionSheet({ title, close, onDismiss, children }: SheetProps) {
  const sheet = useDialog()
  return (
    <dialog
      ref={sheet}
      className="glass sheet options-sheet"
      aria-labelledby="options-title"
      onCancel={(e) => {
        e.preventDefault()
        onDismiss()
      }}
      onClick={(e) => {
        if (e.target === sheet.current) onDismiss()
      }}
    >
      <div className="sheet-interior">
        <header className="row sheet-head">
          <h2 id="options-title" data-initial-focus tabIndex={-1}>
            {title}
          </h2>
          <button data-id="dismiss-options" onClick={onDismiss} aria-label={close}>
            <Icon name="back" size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

type DetailProps = {
  en: boolean
  time: number
  label: string
  playing: boolean
  total: number
  onDismiss: () => void
  onToggle?: () => void
  seek: (t: number) => void
  draw: (canvas: HTMLCanvasElement, time: number) => void
}
export function DetailView({
  en,
  time,
  label,
  playing,
  total,
  onDismiss,
  onToggle,
  seek,
  draw,
}: DetailProps) {
  const dialog = useDialog(),
    canvas = useRef<HTMLCanvasElement>(null),
    stage = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(false)
  useLayoutEffect(() => {
    draw(canvas.current!, time)
  }, [time, draw])
  useLayoutEffect(() => {
    const center = () => {
      const s = stage.current!
      s.scrollLeft = (s.scrollWidth - s.clientWidth) / 2
      s.scrollTop = (s.scrollHeight - s.clientHeight) / 2
    }
    center()
    window.addEventListener('resize', center)
    return () => window.removeEventListener('resize', center)
  }, [zoom])
  const magnify = zoom ? (en ? 'Fit to window' : '符合視窗') : en ? 'Zoom in' : '放大細看'
  return (
    <dialog
      className="detail-view"
      ref={dialog}
      aria-label={en ? 'Full preview' : '放大預覽'}
      onCancel={(e) => {
        e.preventDefault()
        onDismiss()
      }}
      onKeyDown={(e) => {
        if (e.code === 'Space' && e.target === stage.current && onToggle) {
          e.preventDefault()
          onToggle()
        }
      }}
    >
      <div className="detail-layout">
        <div className="detail-top" data-initial-focus tabIndex={-1}>
          <button data-id="zoom-in" onClick={() => setZoom(!zoom)}>
            <Icon name={zoom ? 'expand' : 'plus'} size={18} />
            {magnify}
          </button>
          <button
            data-id="close-zoom"
            onClick={onDismiss}
            aria-label={en ? 'Close preview' : '關閉預覽'}
          >
            <Icon name="back" size={21} />
          </button>
        </div>
        <div
          ref={stage}
          className={'detail-art' + (zoom ? ' zoomed' : '')}
          tabIndex={0}
          onClick={(e) => {
            if (e.target === e.currentTarget) onDismiss()
          }}
        >
          <canvas
            data-id="detail"
            role="img"
            aria-label={en ? 'Artwork' : '作品'}
            width="1080"
            height="1920"
            ref={canvas}
            onClick={onToggle}
          />
        </div>
        {onToggle && (
          <div className="detail-transport">
            <button data-id="detail-play" onClick={onToggle} aria-label={label}>
              <Icon name={playing ? 'pause' : 'play'} size={20} />
            </button>
            <input
              type="range"
              className="slider"
              style={{ '--fill': (time * 100) / total + '%' } as CSSProperties}
              aria-label={en ? 'Playback position' : '播放進度'}
              min="0"
              max={total}
              step=".01"
              value={time}
              onChange={(e) => seek(e.currentTarget.valueAsNumber)}
            />
          </div>
        )}
      </div>
    </dialog>
  )
}
