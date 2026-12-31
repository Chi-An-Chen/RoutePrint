import { useEffect, useRef, useState, useMemo, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Icon } from './icons'
import { isPages, siteLanguage, siteDark, SiteBrand, updateSiteAppearance } from './Site'
import { CityPicker } from './CityPicker'
import { detectHost, plan, routeProblem } from './city'
import {
  trip,
  places,
  initial,
  inkList,
  navigation,
  mins,
  durationDelta,
  modes,
  type Mode,
  type Selection,
  type Place,
  type RouteProvider,
  type Stops,
} from './trip'
import {
  defaults,
  currentDetail,
  levels,
  presets,
  layerKeys,
  layerNames,
  describe,
  type Layers,
} from './layers'
import {
  initialLanguage,
  rememberLanguage,
  englishLayers,
  englishLevels,
  englishModes,
  extraMinutes,
  localizedInk,
  locationDetail,
} from './i18n'
import { draw } from './print'
import './style.css'
import { BackgroundDemo } from './BackgroundDemo'
import { Motion, MotionSliders } from './Motion'
import { InkPicker } from './InkPicker'
import { useAppearance, useStreetMotion } from './preferences'
import './appearance.css'
import { licenses } from './licenses'

const demo = import.meta.env.MODE === 'demo'

type Field = keyof Selection
type Sheet = Field | 'preferences' | 'about' | 'caption' | 'share' | 'preview'
const cssFont = '16px "Manrope Variable"'
const pxFont = '500 16px "IBM Plex Mono"'
function blobPNG(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error('PNG export failed'))), 'image/png'),
  )
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}
function App() {
  const [lang, setLang] = useState<'zh' | 'en'>(() => siteLanguage ?? initialLanguage())
  const en = lang === 'en'
  const tr = (zh: string, enText: string) => (en ? enText : zh)
  const titles: Record<Sheet, string> = {
    from: tr('選擇起點', 'Choose a start'),
    to: tr('選擇終點', 'Choose a destination'),
    via: tr('繞去哪裡？', 'Choose a detour'),
    preferences: tr('設定', 'Settings'),
    about: tr('關於 Routeprint', 'About Routeprint'),
    caption: tr('加一句題字', 'Add a caption'),
    share: tr('分享這段路', 'Share this walk'),
    preview: tr('海報預覽', 'Poster preview'),
  }
  useLayoutEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-Hant-TW'
    document.title =
      (demo ? tr('背景試映 · ', 'Background preview · ') : '') +
      tr('Routeprint · 台北散步海報', 'Routeprint · Taipei walking posters')
  }, [lang])
  const { dark, setDark, custom, setCustom } = useAppearance(siteDark)
  const motion = useStreetMotion()
  const [selected, setSelected] = useState(() => trip(initial))
  const [provider, setHost] = useState<RouteProvider | null>(null)
  const host = isPages ? null : provider
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')
  const inFlight = useRef<AbortController | null>(null)
  useEffect(() => {
    if (isPages) return
    const request = new AbortController()
    detectHost(request.signal)
      .then((v) => {
        if (!request.signal.aborted) setHost(v)
      })
      .catch(() => {})
    return () => {
      request.abort()
      inFlight.current?.abort()
    }
  }, [])
  const [ink, setInk] = useState(0)
  const [mode, setMode] = useState<Mode>('geometry')
  const [preferences, setPreferences] = useState(defaults)
  const [adjust, setAdjust] = useState(false)
  const layers = preferences[mode]
  const level = currentDetail(layers)
  function applyLayers(next: Layers) {
    setPreferences({ ...preferences, [mode]: next })
    setStreets(false)
  }
  const [streets, setStreets] = useState(false)
  const [peek, setPeek] = useState(false)
  const [styling, setStyling] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [solid, setSolid] = useState(false)
  const [mounted, setMounted] = useState(true)
  const [note, setNote] = useState('')
  const [draft, setDraft] = useState('')
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [message, setMessage] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const zoom = useRef<HTMLCanvasElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const lastButton = useRef<HTMLElement | null>(null)
  const timeOut = useRef(0)
  const clock = useRef(0)
  const sel = useMemo(
    () => ({ from: selected.from.id, to: selected.to.id, via: selected.via?.id ?? '' }),
    [selected],
  )
  const { from, to, via, walk, direct } = selected
  const maps = navigation(selected)
  const sheetVisible = sheet !== null
  const picking = sheet === 'from' || sheet === 'to' || sheet === 'via'
  const offset = Math.max(0, ...(selected.gaps ?? []))
  const fullStreet = streets || peek
  const placeNames = (en ? [from.en, via?.en, to.en] : [from.name, via?.name, to.name]).filter(Boolean)
  const inkName = ink === inkList.length ? custom : localizedInk(inkList[ink].name, lang)
  const detailName = en
    ? (level ? englishLevels[level] : 'Custom') + (layers.text ? '' : '-no-text')
    : describe(layers)
  const name =
    [
      'Routeprint',
      ...placeNames.map((n) =>
        Array.from(n ?? '')
          .slice(0, 12)
          .join('')
          .replace(/[\\/:*?"<>|]/g, '-'),
      ),
      inkName,
      tr(modes[mode], englishModes[mode]),
      detailName,
    ].join('_') + '.png'
  const shareSummary =
    placeNames.join(' → ') +
    ' · ' +
    walk.m +
    tr(' 公尺 · 步行約 ', ' m · ~') +
    mins(walk.s) +
    tr(' 分鐘', ' min walk')
  const id = useMemo(() => [sel.from, sel.via, sel.to, mode, ink].join('-'), [sel, mode, ink])
  const notify = (text: string) => {
    setMessage(text)
    clearTimeout(timeOut.current)
    timeOut.current = window.setTimeout(() => setMessage(''), 2400)
  }
  function cancelPlan() {
    inFlight.current?.abort()
    inFlight.current = null
    setPending(false)
    setProblem('')
  }
  const close = () => {
    cancelPlan()
    dialog.current?.close()
    setSheet(null)
  }
  function show(item: Sheet) {
    if (pending) return
    setProblem('')
    lastButton.current = document.activeElement as HTMLElement
    if (item === 'caption') setDraft(note)
    if (item === 'preview') setZoomed(false)
    setMessage('')
    setPeek(false)
    setSheet(item)
  }
  useLayoutEffect(() => {
    if (!sheetVisible) return
    const el = dialog.current!
    if (!el.open) el.showModal()
    else {
      el.scrollTop = 0
      el.querySelector<HTMLButtonElement>('.sheet-head button')?.focus({ preventScroll: true })
    }
    const trigger = lastButton.current?.getBoundingClientRect()
    if (trigger && trigger.width && sheet !== 'preview') {
      const rect = el.getBoundingClientRect()
      el.style.transformOrigin = [
        trigger.x + trigger.width / 2 - rect.left,
        trigger.y + trigger.height / 2 - rect.top,
      ]
        .map((x) => x + 'px')
        .join(' ')
    }
    document.documentElement.classList.add('modal-open')
    if (sheet === 'caption' || (picking && host)) el.querySelector('input')?.focus()
    else if (sheet === 'preview') zoom.current!.getContext('2d')!.drawImage(canvas.current!, 0, 0)
    else el.querySelector<HTMLButtonElement>('[aria-current=true]')?.focus({ preventScroll: true })
    return () => {
      document.documentElement.classList.remove('modal-open')
      lastButton.current?.focus({ preventScroll: true })
    }
  }, [sheetVisible, sheet])
  useEffect(() => {
    Promise.all([document.fonts.load(cssFont), document.fonts.load(pxFont)])
      .catch(() =>
        notify(
          tr(
            '字型無法載入，預覽與下載將使用系統字型。',
            'Font unavailable. Previews and downloads will use the system font.',
          ),
        ),
      )
      .finally(() => setReady(true))
    const release = () => setPeek(false)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('blur', release)
      clearTimeout(timeOut.current)
      clearTimeout(clock.current)
    }
  }, [])
  useLayoutEffect(() => {
    draw(canvas.current!, { t: selected, mode, ink, layers, note, custom })
  }, [selected, ink, mode, note, ready, layers, custom])
  useLayoutEffect(() => {
    if (fullStreet)
      draw(overlay.current!, {
        t: selected,
        mode,
        ink,
        custom,
        layers: { ...levels.完整, text: layers.text },
        note,
      })
  }, [selected, ink, mode, fullStreet, note, ready, layers, custom])
  useEffect(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      canvas.current?.animate([{ opacity: 0.78 }, { opacity: 1 }], { duration: 270, easing: 'ease-out' })
  }, [id])
  async function route(next: Stops) {
    if (isPages || !host) {
      setSelected(trip({ from: next.from.id, to: next.to.id, via: next.via?.id ?? '' }))
      close()
      return
    }
    if (inFlight.current) return
    const request = new AbortController()
    inFlight.current = request
    setPending(true)
    setProblem('')
    const timeout = window.setTimeout(() => request.abort(), 24000)
    try {
      const result = await plan(next, request.signal)
      if (inFlight.current !== request) return
      setSelected(result)
      close()
    } catch (error) {
      if (inFlight.current !== request) return
      const reason = routeProblem(error, en)
      if (sheet) setProblem(reason)
      else notify(reason)
    } finally {
      clearTimeout(timeout)
      if (inFlight.current === request) {
        setPending(false)
        inFlight.current = null
      }
    }
  }
  function swap() {
    void route({ from: to, to: from, via })
  }
  function choose(field: Field, value: Place | null) {
    const next: Stops = { from, to, via }
    if (field === 'via') next.via = value
    else if (value) {
      next[field] = value
      if (host && !selected.provider && via?.id === initial.via && value.source) {
        next.via = null
      } else if (
        via &&
        (via.id === value.id || Math.hypot(via.lon - value.lon, via.lat - value.lat) < 0.000026)
      )
        next.via = null
    }
    void route(next)
  }
  function reset() {
    cancelPlan()
    setStyling(false)
    setSelected(trip(initial))
    setMode('geometry')
    setPreferences(defaults)
    setAdjust(false)
    setInk(0)
    setStreets(false)
    setNote('')
    notify(tr('已還原台北範例', 'Taipei example restored'))
  }
  function printFile() {
    // Persistent layers are in the print pixels. Only a temporary peek is separate.
    return blobPNG(canvas.current!)
  }
  async function save() {
    setBusy(true)
    try {
      download(await printFile(), name)
      setSaved(true)
      clearTimeout(clock.current)
      clock.current = window.setTimeout(() => setSaved(false), 2000)
      notify(tr('已匯出海報 · 1080 × 1350 PNG', 'Poster exported · 1080 × 1350 PNG'))
    } catch {
      notify(tr('匯出未完成，請再試一次。', 'Export failed. Please try again.'))
    } finally {
      setBusy(false)
    }
  }
  async function copyPNG() {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': printFile() })])
      close()
      notify(tr('已複製海報圖片', 'Poster copied'))
    } catch {
      notify(
        tr(
          '瀏覽器無法複製圖片，請改用下載。',
          'Image copying is unavailable. Download the poster instead.',
        ),
      )
    }
  }
  async function copyLink() {
    try {
      try {
        await navigator.clipboard.writeText(maps)
      } catch {
        const box = dialog.current?.querySelector('textarea')
        if (!box) throw Error()
        box.focus()
        box.select()
        if (!document.execCommand('copy')) throw Error()
      }
      close()
      notify(tr('已複製 Google Maps 導航連結', 'Google Maps link copied'))
    } catch {
      notify(tr('請選取網址並手動複製。', 'Select the link and copy it manually.'))
    }
  }
  async function shareFile() {
    try {
      const file = new File([await printFile()], name, { type: 'image/png' })
      if (!navigator.canShare?.({ files: [file] }))
        return notify(
          tr(
            '裝置不支援圖片分享，請改用下載。',
            'Image sharing is unavailable. Download the poster instead.',
          ),
        )
      await navigator.share({ files: [file], title: 'Routeprint', text: shareSummary + '\n' + maps })
      close()
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        notify(tr('請下載圖片並複製連結。', 'Download the poster and copy the link.'))
    }
  }
  const seconds = walk.s - direct.s
  const stateMessage = via
    ? tr(durationDelta(seconds), extraMinutes(seconds))
    : tr('直接步行', 'Direct walk')
  const shortName = (p: typeof from) => tr(p.name, p.id === 'ningxia' ? 'Ningxia Mkt.' : p.en)
  const fieldRow = (field: Field) => {
    const p = selected[field]
    return (
      <button type="button" className={'field ' + field} onClick={() => show(field)} data-id={field}>
        <i className="pin" aria-hidden="true" />
        <span className="fieldname">
          {field === 'from' ? tr('起點', 'From') : field === 'to' ? tr('終點', 'To') : tr('途經', 'Via')}
        </span>
        <strong title={p ? shortName(p) : undefined}>{p && shortName(p)}</strong>
        <Icon name={host ? 'search' : 'down'} size={16} />
      </button>
    )
  }
  const saveButton = (
    <button
      className="download"
      disabled={!ready || busy || pending}
      onClick={save}
      title="1080 × 1350 PNG"
      data-id="save"
    >
      <Icon name={saved ? 'tick' : 'download'} />
      {saved
        ? tr('已下載', 'Downloaded')
        : busy
          ? tr('儲存中…', 'Saving…')
          : tr('下載海報', 'Download poster')}
    </button>
  )
  const link = (
    <a
      href={maps}
      target="_blank"
      rel="noopener noreferrer"
      className="navigate"
      title={tr(
        '用 Google Maps 重新規劃步行導航，路線可能不同',
        'Google Maps recalculates the walk. The route may differ.',
      )}
    >
      <Icon name="navigate" size={18} />
      {tr('Google Maps 重新規劃', 'Open in Google Maps')}
      <Icon name="arrow" size={16} />
    </a>
  )
  const themeAction = dark
    ? tr('切換為亮色', 'Switch to light mode')
    : tr('切換為暗色', 'Switch to dark mode')
  const displayControls = (
    <>
      <button
        className="settings"
        data-id="mount"
        role="switch"
        aria-checked={mounted}
        onClick={() => setMounted(!mounted)}
      >
        {tr('海報玻璃底板', 'Glass poster backing')}
        <i />
      </button>
      <button
        className="settings"
        role="switch"
        data-id="solid"
        aria-checked={solid}
        onClick={() => setSolid(!solid)}
      >
        {tr('實色控制面板', 'Opaque controls')}
        <i />
      </button>
    </>
  )
  const notice = (
    <div className={'toast' + (message ? ' shown' : '')} role="status">
      {message}
    </div>
  )
  return (
    <div
      className={'studio' + (solid ? ' solid' : '') + (host ? ' city-available' : '')}
      onPointerMove={(e) => {
        const glass = (e.target as Element).closest<HTMLElement>('.glass')
        if (!glass || e.pointerType !== 'mouse' || solid) return
        const b = glass.getBoundingClientRect()
        glass.style.setProperty('--mx', Math.round(e.clientX - b.left) + 'px')
        glass.style.setProperty('--my', Math.round(e.clientY - b.top) + 'px')
      }}
    >
      {!demo && (
        <Motion
          scene="ab"
          dark={dark}
          {...motion.values}
          paused={!motion.playing || motion.values.intensity === 0}
        />
      )}
      <header className={demo ? 'mast demo-mast' : 'mast'}>
        <SiteBrand en={en} dark={dark} keepOpen={!!note} />
        {demo && <BackgroundDemo en={en} dark={dark} />}
        <div className="header-buttons">
          <div className="glass tools">
            <button
              data-id="language"
              lang={en ? 'zh-Hant-TW' : 'en'}
              aria-label={tr('Switch to English', '切換至繁體中文')}
              title={tr('Switch to English', '切換至繁體中文')}
              onClick={() => {
                const next = en ? 'zh' : 'en'
                setMessage('')
                setLang(next)
                rememberLanguage(next)
                updateSiteAppearance(!en, dark)
              }}
            >
              {tr('EN', '繁中')}
            </button>
            <i />
            <button
              data-id="theme"
              onClick={() => {
                setDark(!dark)
                updateSiteAppearance(en, !dark)
              }}
              title={themeAction}
              aria-label={themeAction}
            >
              <Icon name={dark ? 'sun' : 'moon'} size={19} />
            </button>
            <i />
            <button
              data-id="share"
              disabled={!ready || pending}
              onClick={() => show('share')}
              aria-label={tr('分享', 'Share')}
              title={tr('分享圖片與導航連結', 'Share the poster and directions')}
            >
              <Icon name="share" size={20} />
              <span>{tr('分享', 'Share')}</span>
            </button>
            <i />
            <button
              data-id={demo ? 'about' : 'settings'}
              onClick={() => show(demo ? 'about' : 'preferences')}
              aria-label={demo ? titles.about : titles.preferences}
              title={demo ? titles.about : titles.preferences}
              aria-haspopup="dialog"
            >
              <Icon name={demo ? 'info' : 'gear'} size={21} />
            </button>
          </div>
          <button
            className="mobile-save"
            onClick={save}
            disabled={!ready || busy || pending}
            aria-label={saved ? tr('已下載', 'Downloaded') : tr('下載海報', 'Download poster')}
            title={tr('下載海報', 'Download poster')}
          >
            <Icon name={saved ? 'tick' : 'download'} size={19} />
          </button>
        </div>
      </header>
      <main className="workspace">
        <section className="stage" aria-label={tr('台北海報', 'Taipei poster')}>
          <div className={mounted ? 'print-mount mounted' : 'print-mount'}>
            <div className="paper">
              <canvas
                width="1080"
                height="1350"
                ref={canvas}
                aria-label={shareSummary}
                role="img"
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  setPeek(true)
                }}
                onLostPointerCapture={() => setPeek(false)}
                onPointerUp={() => setPeek(false)}
                onPointerCancel={() => setPeek(false)}
                onContextMenu={(e) => e.preventDefault()}
                title={tr('按住海報查看周邊街道', 'Hold the poster to see nearby streets')}
              />
              {fullStreet && (
                <canvas
                  width="1080"
                  height="1350"
                  ref={overlay}
                  className="street-overlay"
                  aria-hidden="true"
                />
              )}
            </div>
          </div>
          <div className="glass preview-tools">
            <button
              onClick={() => {
                setStreets(!streets)
                if (!streets)
                  notify(
                    layers.streets
                      ? tr(
                          '暫看完整街區，下載依圖層設定。',
                          'Street preview only. Your download uses the selected layers.',
                        )
                      : tr(
                          '暫看街道。要印上路名，請選「背景細節 → 完整」。',
                          'To print street names, choose Full under Map detail.',
                        ),
                  )
              }}
              aria-pressed={streets}
              data-id="streets"
            >
              <Icon name="map" size={18} />
              {streets ? tr('回到海報', 'Back') : tr('暫看街道', 'Peek')}
            </button>
            <i />
            <button
              onClick={() => {
                setStreets(false)
                show('caption')
              }}
              title={tr('加入個人題字', 'Add a personal caption')}
              data-id="caption"
            >
              <Icon name="pen" size={18} />
              {note ? tr('改題字', 'Edit caption') : tr('加題字', 'Caption')}
            </button>
            <i />
            <button
              disabled={!ready || pending}
              onClick={() => show('preview')}
              aria-label={tr('放大預覽', 'Enlarge preview')}
              title={tr('放大預覽', 'Enlarge preview')}
            >
              <Icon name="expand" size={18} />
            </button>
          </div>
        </section>
        <section
          className={'inspector glass' + (styling ? ' styling' : '')}
          aria-label={tr('海報編輯器', 'Poster editor')}
        >
          <div className="row lead">
            <h1>{tr('散步路線', 'Walking route')}</h1>
            <div role="group" aria-label={tr('編輯項目', 'Editor options')} className="mobile-tabs">
              <button aria-pressed={!styling} onClick={() => setStyling(false)}>
                {tr('散步路線', 'Route')}
              </button>
              <button aria-pressed={styling} onClick={() => setStyling(true)}>
                {tr('海報樣式', 'Poster')}
              </button>
            </div>
            <button
              className="reset"
              onClick={reset}
              title={tr('還原台北範例', 'Restore Taipei example')}
              aria-label={tr('重設', 'Reset')}
            >
              <Icon name="reset" size={19} />
            </button>
          </div>
          <div className="route-fields">
            {fieldRow('from')}
            <div className="divider" />
            {fieldRow('to')}
            <button
              className="swap"
              title={tr('交換起點與終點', 'Swap start and destination')}
              aria-label={tr('交換起點與終點', 'Swap start and destination')}
              onClick={swap}
            >
              <Icon name="swap" size={18} />
            </button>
          </div>
          <div className={'stop' + (via ? ' added' : '')}>
            <button className="viaPicker" data-id="via" onClick={() => show('via')}>
              <Icon name={via ? 'route' : 'plus'} size={20} />
              <span>{via ? tr('繞一下 · ', 'Via ') + shortName(via) : tr('繞一下', 'Detour')}</span>
              {via && <Icon name="down" size={15} />}
              <small>{via ? stateMessage : tr('加入途經點', 'Add a stop')}</small>
            </button>
            {via && (
              <button
                aria-label={tr('移除途經點', 'Remove stop')}
                title={tr('改走原路', 'Use direct route')}
                className="remove"
                onClick={() => choose('via', null)}
              >
                <Icon name="back" size={16} />
              </button>
            )}
          </div>
          <div className="style-section">
            <h2>{tr('海報構圖', 'Poster style')}</h2>
            <div className="seg" role="group" aria-label={tr('海報構圖', 'Poster style')}>
              <span className={'indicator ' + mode} />
              {(Object.keys(modes) as Mode[]).map((m) => (
                <button
                  key={m}
                  aria-pressed={mode === m}
                  onClick={() => {
                    setMode(m)
                    setStreets(false)
                  }}
                  data-id={m}
                >
                  <Icon name={m} size={20} />
                  {tr(modes[m], englishModes[m])}
                </button>
              ))}
            </div>
          </div>
          <div className="layer-section">
            <div className="row">
              <h2>{tr('背景細節', 'Map detail')}</h2>
              <button
                className="adjust"
                data-id="adjust"
                onClick={() => setAdjust(!adjust)}
                aria-expanded={adjust}
                aria-controls="fine"
              >
                <Icon name="layers" size={16} />
                {adjust
                  ? tr('收合圖層', 'Hide layers')
                  : level
                    ? tr('調整圖層', 'Edit layers')
                    : tr('自訂圖層', 'Custom layers')}
              </button>
            </div>
            <div className="levels" role="group" aria-label={tr('背景細節', 'Map detail')}>
              {presets.map((n) => (
                <button
                  key={n}
                  aria-pressed={level === n}
                  data-level={n}
                  onClick={() => applyLayers({ ...levels[n], text: layers.text })}
                >
                  {tr(n, englishLevels[n])}
                </button>
              ))}
            </div>
            <div id="fine" role="group" aria-label={tr('自訂圖層', 'Custom layers')} hidden={!adjust}>
              {layerKeys.map((k) => (
                <button
                  key={k}
                  data-layer={k}
                  aria-pressed={layers[k]}
                  onClick={() => applyLayers({ ...layers, [k]: !layers[k] })}
                >
                  <i>{layers[k] && <Icon name="tick" size={13} />}</i>
                  {tr(layerNames[k], englishLayers[k])}
                </button>
              ))}
            </div>
          </div>
          <div className="ink-section">
            <div className="row">
              <h2>{tr('墨色', 'Ink')}</h2>
              <span className="ink-name">{inkName}</span>
            </div>
            <div role="group" aria-label={tr('墨色', 'Ink')} className="palette">
              {inkList.map((color, i) => (
                <button
                  key={color.name}
                  aria-pressed={i === ink}
                  aria-label={localizedInk(color.name, lang)}
                  title={localizedInk(color.name, lang)}
                  style={{ color: color.color }}
                  onClick={() => {
                    setStreets(false)
                    setInk(i)
                  }}
                >
                  <i>{ink === i && <Icon name="tick" size={17} />}</i>
                </button>
              ))}
              <InkPicker
                lang={lang}
                mode={mode}
                custom={custom}
                active={ink === inkList.length}
                onChange={(value) => {
                  setStreets(false)
                  setCustom(value)
                  setInk(inkList.length)
                }}
              />
            </div>
          </div>
          <div className="facts row" aria-live="polite" aria-atomic="true">
            <span>
              <Icon name="walk" size={19} />
              {walk.m}
              {tr(' 公尺', ' m')}
              <span className="sep">·</span>
              {tr('約 ', '~')}
              {mins(walk.s)}
              {tr(' 分鐘', ' min')}
            </span>
            {link}
          </div>
          {host && (
            <div className="provider-note" role="status">
              {pending ? (
                tr('正在規劃步行路線…', 'Planning your walk…')
              ) : !selected.provider ? (
                tr(
                  '台北散步範例 · 點選地點即可搜尋或在地圖選點',
                  'Taipei sample · Select a stop to search or pick on a map',
                )
              ) : selected.provider === 'geoapify' ? (
                <>
                  Powered by{' '}
                  <a href="https://www.geoapify.com/" target="_blank" rel="noopener">
                    Geoapify
                  </a>
                </>
              ) : selected.fallback ? (
                tr('已改用自架步行路網', 'Using the local walking network as fallback')
              ) : (
                tr('台北市 · 自架步行路網', 'Taipei · Local walking network')
              )}
              {!pending &&
                offset > 25 &&
                tr(
                  ' · 選點到路網最遠約 ' + offset + ' 公尺',
                  ' · Up to ' + offset + ' m to the walking network',
                )}
              {!pending &&
                selected.map &&
                !selected.map.detail &&
                layers.buildings &&
                tr(' · 遠景省略建築', ' · Buildings hidden at this scale')}
            </div>
          )}
          {saveButton}
        </section>
      </main>
      <p className="sr-only" aria-live="polite">
        {shareSummary}
      </p>
      {!sheet && notice}
      {sheet && (
        <dialog
          ref={dialog}
          className={'sheet glass ' + sheet + (picking && host ? ' city-dialog' : '')}
          aria-labelledby="sheet-title"
          onCancel={(e) => {
            e.preventDefault()
            close()
          }}
          onClick={(e) => {
            if (e.currentTarget === e.target) {
              const b = e.currentTarget.getBoundingClientRect()
              if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
                close()
            }
          }}
        >
          <div className="row sheet-head">
            <h2 id="sheet-title">{titles[sheet]}</h2>
            <button aria-label={tr('關閉', 'Close')} onClick={close}>
              <Icon name="back" />
            </button>
          </div>
          {picking && host && (
            <CityPicker
              field={sheet}
              en={en}
              dark={dark}
              current={selected}
              provider={host}
              change={(p) => choose(sheet, p)}
              pending={pending}
              problem={problem}
              clearProblem={() => setProblem('')}
            />
          )}
          {picking && !host && (
            <div className="locations">
              <p>
                {tr('台北散步 · ', 'Taipei walks · ')}
                {sheet === 'via'
                  ? tr('在路上多停一站', 'Add a stop along the way')
                  : tr('六個精選地點', 'Six selected places')}
              </p>
              {places.map((p) => {
                if (sheet === 'via' && (p.id === from.id || p.id === to.id)) return null
                const locked =
                  sheet === 'from' ? p.id === to.id : sheet === 'to' ? p.id === from.id : false
                return (
                  <button
                    key={p.id}
                    data-place={p.id}
                    disabled={locked}
                    aria-current={sel[sheet] === p.id}
                    onClick={() => choose(sheet, p)}
                  >
                    <span>
                      {tr(p.name, p.en)}
                      <small>{locationDetail(p, lang)}</small>
                    </span>
                    {locked ? (
                      <small>
                        {sheet === 'from' ? tr('已是終點', 'Destination') : tr('已是起點', 'Start')}
                      </small>
                    ) : sel[sheet] === p.id ? (
                      <Icon name="tick" />
                    ) : (
                      <small>{p.id === via?.id ? tr('已是途經點', 'Current stop') : tr(p.en, '')}</small>
                    )}
                  </button>
                )
              })}
              {sheet === 'via' && via && (
                <button onClick={() => choose('via', null)}>
                  {tr('改走原路', 'Use direct route')} <Icon name="back" size={17} />
                </button>
              )}
            </div>
          )}
          {sheet === 'preferences' && (
            <>
              <div className="street-settings">
                <button
                  className="settings"
                  data-id="motion"
                  role="switch"
                  aria-checked={motion.playing}
                  onClick={motion.toggle}
                >
                  {tr('街網動畫', 'Street animation')}
                  <i />
                </button>
                {motion.reduced && (
                  <p>
                    {tr(
                      '已依系統的「減少動態效果」設定暫停。',
                      'Paused by your Reduce Motion preference.',
                    )}
                  </p>
                )}
                <MotionSliders en={en} values={motion.values} change={motion.change} />
                <button className="simple" data-id="motion-reset" onClick={motion.reset}>
                  <Icon name="reset" size={15} />
                  {tr('還原預設值', 'Reset sliders')}
                </button>
              </div>
              <div className="display-settings">{displayControls}</div>
              <button className="about-link" data-id="about" onClick={() => setSheet('about')}>
                <Icon name="info" size={18} />
                {titles.about}
                <Icon name="down" size={15} />
              </button>
            </>
          )}
          {sheet === 'about' && (
            <div className="body-copy">
              <strong lang="en">Turn places into keepsakes.</strong>
              {isPages && (
                <p>
                  {tr(
                    '試玩版使用六個地點和預先計算的步行路線。',
                    'This demo uses six places and precomputed walking routes.',
                  )}{' '}
                  <a
                    href="https://github.com/Chi-An-Chen/Routeprint-public/blob/main/SELF_HOST.md"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {tr(
                      '自架版可搜尋台北市、地圖選點和規劃路線。',
                      'Self-host to search Taipei, choose map pins and plan routes.',
                    )}
                  </a>
                </p>
              )}
              <p>
                {host
                  ? tr(
                      '在起點、終點或「繞一下」搜尋台北市的地址、捷運出口和地標，也能拖動地圖選點。粗線是選定的走法，虛線保留原路。',
                      'Search Taipei addresses, station exits and places, or pick a map pin. The bold line follows your chosen walk. The dashed line shows the direct route.',
                    )
                  : tr(
                      '台北散步系列收錄六個地點。選好起點和終點，試試「繞一下」。粗線是選定的路，虛線保留原路。輪廓與節奏版用色塊標出兩條路之間的街區。',
                      'Pick a start and destination from six places in Taipei. Add a detour to compare walks. The bold line follows your route, the dashed line shows the original walk, and Contour and Rhythm shade the blocks between them.',
                    )}
              </p>
              <p>
                {tr(
                  '「幾何」用圓、三角、方形依序標示起點、途經與終點。留白時簡化路線轉折，沿途小圓點取自街口。加入地圖圖層會回到街道座標。路線僅供示意。',
                  'Geometry uses a circle for the start, a triangle for the detour and a square for the destination. Bare simplifies turns and shows intersections as small dots. Adding map layers restores the street coordinates. The drawing is illustrative.',
                )}
              </p>
              <p>
                {tr(
                  '「輪廓」保留圓形構圖，「節奏」用反白刻度標記街口。三種構圖分別記住本次的圖層選擇。選「留白」再關閉「海報文字」，只留下圖形與必要的圖資署名。',
                  'Contour frames the city in a circle. Rhythm marks intersections with light ticks. Each style keeps its own layer settings for this session. Select Bare and turn off Poster text for just the shapes and required map credits.',
                )}
              </p>
              <p>
                {tr(
                  '按住海報或點「暫看街道」只供比對。要把街名印進作品，請選「完整」或在「調整圖層」開啟路名。',
                  'Hold the poster or tap Peek for a temporary street view. To print street names, choose Full or turn on Road names in Edit layers.',
                )}
              </p>
              <p>
                {host
                  ? tr(
                      '步行規劃以附近可走路網為準，可能與實際入口有距離。自架路網以每小時 4.5 公里估時，Geoapify 路線採其預估值。請留意現場通行狀況，Google Maps 將重新算路。',
                      'Stops snap to the walking network and may differ from actual entrances. Local estimates assume 4.5 km/h. Geoapify provides its own estimates. Check conditions on site. Google Maps recalculates directions.',
                    )
                  : tr(
                      '步行估時以時速 4.5 公里計算，不含停留和等候號誌。路線依地面路網規劃，請留意現場通行狀況。Google Maps 開啟後會重新規劃。',
                      'Walking times assume 4.5 km/h and exclude stops and traffic lights. Routes follow a street-level walking network. Check local conditions. Google Maps recalculates the route when opened.',
                    )}
              </p>
              <p>
                {tr(
                  '頂欄可切換語言和明暗。海報保留台北在地字樣。最右邊的筆形色票可自訂墨色。街網光點沿實際道路模擬移動，連線只表示光點靠近。工作區背景不會印在海報上。',
                  'Switch language and theme in the toolbar. The poster keeps its local Taipei lettering. Edit the last ink swatch for a custom color. The background simulates lights on real streets, with links between nearby lights. It stays off the print.',
                )}
              </p>
              {demo && displayControls}
              <details>
                <summary>{tr('資料與授權', 'Data and licenses')}</summary>
                {host && (
                  <>
                    <p>
                      臺北市政府民政局 ·
                      臺北市門牌位置數值資料（2026-12-02）、臺北市區界圖（2022-09-15）。臺北大眾捷運股份有限公司
                      · 臺北捷運車站出入口座標（2026-08-04）。臺北市政府工務局公園路燈工程管理處 ·
                      臺北市公園基本資料（2026-12-31 擷取）。以上開放資料依
                      <a href="https://data.gov.tw/license" target="_blank" rel="noreferrer">
                        政府資料開放授權條款第 1 版
                      </a>
                      進行公眾釋出，使用者於遵守條款各項規定之前提下，得利用之。
                    </p>
                    <p>
                      {tr('台北街道、步行路網及地標', 'Taipei streets, walking network and places')} · ©
                      OpenStreetMap contributors · ODbL 1.0 ·{' '}
                      <a href="/api/osm.sqlite" download>
                        {tr('路網資料', 'Network')}
                      </a>{' '}
                      ·{' '}
                      <a href="/api/search.sqlite" download>
                        {tr('搜尋索引', 'Index')}
                      </a>{' '}
                      ·{' '}
                      <a href="/api/sources" download>
                        {tr('來源與重建', 'Sources and build instructions')}
                      </a>
                    </p>
                    {host === 'geoapify' && (
                      <p>
                        Powered by{' '}
                        <a href="https://www.geoapify.com/" target="_blank" rel="noopener">
                          Geoapify
                        </a>
                        .{' '}
                        {tr(
                          '規劃時會把選定座標送至 Geoapify，服務不可用時切回自架路網。',
                          'Selected coordinates are sent to Geoapify for routing. The local network takes over if unavailable.',
                        )}
                      </p>
                    )}
                  </>
                )}
                <p>
                  {tr('原始示範地點、路線和街道採 ', 'Places, routes and streets ')}
                  <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                    © OpenStreetMap contributors
                  </a>
                  {tr('（2026-12-31），依 ', ' (2026-12-31), licensed under ')}
                  <a
                    href="https://opendatacommons.org/licenses/odbl/1-0/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    ODbL 1.0
                  </a>
                  {tr(
                    ' 提供。地理資料與重建說明隨專案附上。',
                    '. The project includes the data and instructions for rebuilding it.',
                  )}
                </p>
                <button
                  className="simple"
                  data-id="street-data"
                  onClick={async () => {
                    const { default: geo } = await import('./data/map.json')
                    const { default: routes } = await import('./data/routes.json')
                    download(
                      new Blob(
                        [
                          JSON.stringify({
                            source:
                              '© OpenStreetMap contributors https://www.openstreetmap.org/copyright',
                            license: 'ODbL 1.0',
                            licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
                            date: '2026-12-31',
                            ...geo,
                            ...routes,
                          }),
                        ],
                        { type: 'application/json' },
                      ),
                      'Taipei-OSM-ODbL.json',
                    )
                  }}
                >
                  {tr('下載示範街區資料', 'Download derived map data')}
                </button>
                <pre>{licenses}</pre>
              </details>
            </div>
          )}
          {sheet === 'caption' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (draft.trim()) applyLayers({ ...layers, text: true })
                setNote(draft.trim())
                close()
              }}
            >
              <p>
                {tr(
                  '在海報下方留一行字，最多 24 字。',
                  'Add a line below the route, up to 24 characters.',
                )}
              </p>
              <input
                value={draft}
                autoComplete="off"
                maxLength={24}
                aria-label={tr('題字', 'Caption')}
                placeholder={tr('為了一碗冰，多走一段路。', 'A detour for shaved ice.')}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="row">
                <button
                  type="button"
                  className="simple"
                  onClick={() => {
                    setNote('')
                    close()
                  }}
                >
                  {tr('清除題字', 'Clear caption')}
                </button>
                <button className="primary">{tr('完成', 'Done')}</button>
              </div>
            </form>
          )}
          {sheet === 'share' && (
            <div className="share-content">
              <p>{shareSummary}</p>
              {typeof navigator.share === 'function' && (
                <button onClick={shareFile}>
                  <Icon name="share" />
                  {tr('分享圖片與連結', 'Share poster and link')}
                </button>
              )}
              {typeof navigator.clipboard?.write === 'function' &&
              typeof ClipboardItem !== 'undefined' ? (
                <button onClick={copyPNG}>
                  <Icon name="image" />
                  {tr('複製海報圖片', 'Copy poster image')}
                </button>
              ) : (
                <button onClick={save}>
                  <Icon name="download" />
                  {tr('下載圖片', 'Download image')}
                </button>
              )}
              <button onClick={copyLink}>
                <Icon name="copy" />
                {tr('複製導航連結', 'Copy directions link')}
              </button>
              <textarea
                aria-label={tr('導航連結', 'Directions link')}
                readOnly
                value={maps}
                onFocus={(e) => e.currentTarget.select()}
              />
              <small>
                {tr(
                  'Google Maps 會重新規劃，實際路線可能與海報不同。',
                  'Google Maps recalculates the walk. The route may differ from the poster.',
                )}
              </small>
            </div>
          )}
          {sheet === 'preview' && (
            <div className="zoom-container">
              <div className={'magnifier' + (zoomed ? ' zoomed' : '')}>
                <button
                  aria-label={zoomed ? tr('縮小', 'Zoom out') : tr('看原尺寸', 'View full size')}
                  onClick={() => setZoomed(!zoomed)}
                >
                  <canvas width="1080" height="1350" ref={zoom} aria-label={shareSummary} />
                </button>
              </div>
              <div className="print-actions">
                <button onClick={() => setZoomed(!zoomed)} className="simple">
                  {zoomed ? tr('縮至視窗', 'Fit to screen') : tr('原始尺寸', 'Actual size')}
                </button>
                {saveButton}
              </div>
            </div>
          )}
          {notice}
        </dialog>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
