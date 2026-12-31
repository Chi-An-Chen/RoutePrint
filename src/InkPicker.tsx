import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from './icons'
import { DEFAULT_CUSTOM, normalizeHex, onInk, resolveInk } from './ink'
import { inkList, type Mode } from './trip'
import './ink.css'

type Props = {
  lang: 'zh' | 'en'
  custom: string
  active: boolean
  mode: Mode
  onChange: (hex: string) => void
}

export function InkPicker({ lang, custom, active, mode, onChange }: Props) {
  const en = lang === 'en'
  const label = en ? 'Custom ink' : '自訂墨色'
  const value = normalizeHex(custom) ?? DEFAULT_CUSTOM
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const code = useRef<HTMLInputElement>(null)
  const id = useId()
  const valid = normalizeHex(draft)
  const tone = resolveInk(inkList.length, value, mode === 'rhythm')
  const hint = !valid
    ? en
      ? 'Enter 3 or 6 hex digits, e.g. #725586.'
      : '請輸入 3 或 6 位色碼，例如 #725586。'
    : mode === 'rhythm'
      ? en
        ? 'Rhythm uses this ink as the background. Text and lines adapt for contrast.'
        : '節奏版以選色為底，自動搭配深淺字色與線條。'
      : tone.darkPaper
        ? en
          ? 'Pale ink. Dark paper keeps your exact color visible.'
          : '墨色較淡，已換用深色紙，保留原選色。'
        : tone.fg !== tone.line
          ? en
            ? 'Line color preserved. Text is darker for readability.'
            : '保留原色線條，文字略加深以方便閱讀。'
          : en
            ? 'Choose a color or enter a hex code.'
            : '點色塊選色，或直接輸入 HEX 色碼。'

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  function apply(next: string) {
    setDraft(next)
    const color = normalizeHex(next)
    if (color && color !== value) onChange(color)
  }
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!panel.current?.contains(e.target as Node)) setOpen(false)
    }
    function keyboard(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', keyboard)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', keyboard)
    }
  }, [open])

  return (
    <div className="ink-picker" ref={panel}>
      <button
        type="button"
        data-id="custom-ink"
        aria-label={label}
        title={label + ' · ' + value}
        aria-pressed={active}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        className="custom-ink"
        style={{ color: value }}
        onClick={(event) => {
          if (open) {
            close()
            return
          }
          setDraft(value)
          onChange(value)
          setOpen(true)
          if (event.detail === 0)
            requestAnimationFrame(() => code.current?.focus({ preventScroll: true }))
        }}
      >
        <i>
          <span style={{ color: onInk(value) }}>
            <Icon name="pen" size={16} />
          </span>
        </i>
      </button>
      {open && (
        <section className="ink-popup" id={id} role="dialog" aria-label={label}>
          <div className="row">
            <strong>{label}</strong>
            <button
              type="button"
              data-id="custom-reset"
              className="ink-restore"
              onClick={() => apply(DEFAULT_CUSTOM)}
            >
              {en ? 'Restore default' : '還原預設'}
            </button>
          </div>
          <div className="ink-controls">
            <input
              type="color"
              data-id="custom-color"
              aria-label={en ? 'Choose color' : '選擇顏色'}
              value={value}
              onInput={(e) => apply(e.currentTarget.value.toUpperCase())}
            />
            <input
              type="text"
              ref={code}
              data-id="custom-hex"
              aria-label={en ? 'Hex color' : 'HEX 色碼'}
              aria-describedby={id + '-hint'}
              aria-invalid={!valid}
              value={draft}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="characters"
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => apply(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && valid && !e.nativeEvent.isComposing) close()
              }}
            />
            <button
              type="button"
              className="ink-done"
              data-id="custom-done"
              disabled={!valid}
              onClick={close}
            >
              {en ? 'Done' : '完成'}
            </button>
          </div>
          <p id={id + '-hint'} aria-live="polite">
            {hint}
          </p>
        </section>
      )}
    </div>
  )
}
