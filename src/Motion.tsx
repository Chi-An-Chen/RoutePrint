import { useEffect, useRef, type CSSProperties } from 'react'
import { scenePainter, type Scene } from './scenes'
import { motionRanges, type MotionKey, type MotionValues } from './motionSettings'
import './motion.css'

export function Motion({
  scene,
  dark,
  intensity,
  speed,
  links = 0,
  paused,
}: {
  scene: Scene
  dark: boolean
  intensity: number
  speed: number
  links?: number
  paused: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const playhead = useRef(0)
  const rate = useRef(speed)
  rate.current = speed
  const linkStrength = useRef(links)
  const repaint = useRef<() => void>(undefined)
  useEffect(() => {
    linkStrength.current = links
    repaint.current?.()
  }, [links])
  useEffect(() => {
    const el = canvas.current!
    let paint: ReturnType<typeof scenePainter> | undefined
    const draw = () => paint?.(playhead.current, linkStrength.current / 100)
    repaint.current = draw
    let last: number | undefined
    let frame: number | undefined
    function stop() {
      if (frame !== undefined) cancelAnimationFrame(frame)
      frame = last = undefined
    }
    function redraw() {
      stop()
      draw()
      if (!paused && !document.hidden) frame = requestAnimationFrame(tick)
    }
    function tick(now: number) {
      if (last === undefined) last = now
      const dt = now - last
      if (dt >= (el.width < 900 ? 55 : 40)) {
        playhead.current += (Math.min(dt, 100) * rate.current) / 1000
        draw()
        last = now
      }
      frame = requestAnimationFrame(tick)
    }
    const observer = new ResizeObserver(() => {
      paint = scenePainter(el, scene, dark)
      visible()
    })
    observer.observe(el)
    const contrast = matchMedia('(prefers-contrast: more)')
    const visible = () => (document.hidden || contrast.matches ? stop() : redraw())
    contrast.addEventListener('change', visible)
    document.addEventListener('visibilitychange', visible)
    return () => {
      repaint.current = undefined
      stop()
      observer.disconnect()
      contrast.removeEventListener('change', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [scene, dark, paused])
  return (
    <div className={'atmosphere motion scene-' + scene} aria-hidden="true">
      <canvas ref={canvas} style={{ opacity: intensity / 100 }} />
    </div>
  )
}

type SliderProps = {
  en: boolean
  values: Omit<MotionValues, 'links'> & { links?: number }
  change: (key: MotionKey, value: number) => void
}
export function MotionSliders({ en, values, change }: SliderProps) {
  const titles = en
    ? { intensity: 'Intensity', speed: 'Speed', links: 'Link opacity' }
    : { intensity: '強度', speed: '速度', links: '連線濃度' }
  return (
    <div className="motion-sliders">
      {(Object.keys(motionRanges) as MotionKey[]).map((key) => {
        const value = values[key]
        if (value === undefined) return null
        const { min, max, step } = motionRanges[key]
        const formatted = value + (key === 'speed' ? '×' : '%')
        return (
          <label key={key}>
            <span>{titles[key]}</span>
            <input
              type="range"
              className="slider"
              data-control={key}
              aria-label={titles[key]}
              aria-valuetext={formatted}
              min={min}
              max={max}
              step={step}
              value={value}
              style={{ '--fill': ((value - min) * 100) / (max - min) + '%' } as CSSProperties}
              onChange={(e) => change(key, e.currentTarget.valueAsNumber)}
            />
            <output>{formatted}</output>
          </label>
        )
      })}
    </div>
  )
}
