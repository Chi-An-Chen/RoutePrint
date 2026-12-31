import { useEffect, useRef, useState } from 'react'
import './demo.css'
import { Icon } from './icons'
import { Motion, MotionSliders } from './Motion'
import { motionDefaults } from './motionSettings'

const concepts = {
  still: ['原版', 'Static'],
  a: ['A 星網', 'A Drift'],
  b: ['B 街脈', 'B Walk'],
  ab: ['A+B 街網', 'A+B Grid'],
  c: ['C 墨流', 'C Tide'],
}
type Style = keyof typeof concepts
const variants = Object.keys(concepts) as Style[]
function selectedScene(): Style {
  const search = new URLSearchParams(location.search).get('bg')
  return variants.find((s) => s === search?.toLowerCase()) ?? 'ab'
}
const defaults = {
  a: { intensity: 62, speed: 1 },
  b: { intensity: 55, speed: 1 },
  ab: motionDefaults,
  c: { intensity: 54, speed: 1 },
}
function StaticScene() {
  return (
    <div className="atmosphere" aria-hidden="true">
      <div className="wave w1" />
      <div className="wave w2" />
      <div className="wave w3" />
    </div>
  )
}

// Only bundled in the review build. Trials never set the main app's default.
export function BackgroundDemo({ en, dark }: { en: boolean; dark: boolean }) {
  const [style, setStyle] = useState<Style>(selectedScene)
  const [settings, setSettings] = useState(defaults)
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const tune = useRef<HTMLButtonElement>(null)
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const pauseLabel = paused
    ? tr('播放背景動畫', 'Play background')
    : tr('暫停背景動畫', 'Pause background')
  const adjustLabel = tr('調整動畫', 'Motion settings')
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => {
      if (reduce.matches) setPaused(true)
    }
    reduce.addEventListener('change', onChange)
    return () => reduce.removeEventListener('change', onChange)
  }, [])
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => {
      if (!panel.current?.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        tune.current?.focus()
      }
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  const active = style === 'still' ? null : settings[style]
  return (
    <>
      {style === 'still' ? (
        <StaticScene />
      ) : (
        <Motion
          scene={style}
          dark={dark}
          {...settings[style]}
          paused={paused || settings[style].intensity === 0}
        />
      )}
      <div
        className="demo-bar glass"
        role="group"
        aria-label={tr('背景試映', 'Background preview')}
        ref={panel}
      >
        {variants.map((s) => (
          <button
            key={s}
            data-bg={s}
            data-short={concepts[s][en ? 1 : 0].split(' ')[0]}
            aria-label={concepts[s][en ? 1 : 0]}
            title={concepts[s][en ? 1 : 0]}
            onClick={() => {
              setStyle(s)
              if (s === 'still') setOpen(false)
            }}
            aria-pressed={style === s}
          >
            <span>{concepts[s][en ? 1 : 0]}</span>
          </button>
        ))}
        <i />
        <button
          data-id="pause"
          aria-label={pauseLabel}
          title={pauseLabel}
          disabled={!active}
          onClick={() => setPaused(!paused)}
        >
          <Icon name={paused ? 'play' : 'pause'} size={18} />
        </button>
        <button
          ref={tune}
          data-id="tune"
          aria-label={adjustLabel}
          title={adjustLabel}
          disabled={!active}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name="tune" size={19} />
        </button>
        {open && style !== 'still' && active && (
          <div className="demo-tuning" role="group" aria-label={adjustLabel}>
            <p>
              {tr('背景試映', 'Background preview')} · {concepts[style][en ? 1 : 0]}
            </p>
            <MotionSliders
              en={en}
              values={active}
              change={(key, value) => setSettings({ ...settings, [style]: { ...active, [key]: value } })}
            />
            <div className="row">
              <button
                className="simple"
                onClick={() => setSettings({ ...settings, [style]: defaults[style] })}
              >
                {tr('還原此款', 'Reset style')}
              </button>
              <button
                className="simple"
                onClick={() => {
                  setOpen(false)
                  tune.current?.focus()
                }}
              >
                {tr('完成', 'Done')}
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
