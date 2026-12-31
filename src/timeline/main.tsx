import {
  type CSSProperties,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createRoot } from 'react-dom/client'
import { Icon } from '../icons'
import { isPages, SiteBrand, siteLanguage, siteDark, updateSiteAppearance } from '../Site'
import '../style.css'
import '../appearance.css'
import './timeline.css'
import type { Album } from './model'
import { painter } from './print'
import { mapExample } from './mapSample'
import { makeJourney, selectDay } from './journey'
import { makeRecap } from './recap'
import { dateBounds, sliceDates } from './dates'
import { mapPainter } from './mapPrint'
import { atlasDownload, type MapStyle } from './atlas'
import { sheetsReady } from './satellite'
import { DetailView, OptionSheet, useMedia } from './viewer'
import { makeStory, pad, monthName, position, range } from './story'
import { renderVideo, supportsVideo } from './video'
import Reader from './import.worker?worker&inline'
import { licenses } from '../licenses'

const sample = mapExample()
const cover: Work = { album: sample, sample: true }
const format = (t: number) => pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60))
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const lock = (
  <svg
    width="15"
    height="15"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    aria-hidden="true"
  >
    <rect x="4" y="8" width="12" height="10" rx="2.5" />
    <path d="M6 8V6a4 4 0 0 1 8 0v2M10 12v2" strokeLinecap="round" />
  </svg>
)
type Work = { album: Album; sample: boolean }
type Period = { from: string; to: string }

function App() {
  const [en, english] = useState(siteLanguage === 'en')
  const [dark, setDark] = useState(siteDark ?? true)
  const [work, setWork] = useState<Work | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [playing, play] = useState(false)
  const [drag, setDrag] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [time, setTime] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const about = useRef<HTMLDialogElement>(null)
  const worker = useRef<Worker | null>(null)
  const write = useRef<AbortController | null>(null)
  const generation = useRef(0)
  const urls = useRef(new Set<string>())
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const [map, setMap] = useState(location.hash !== '#prints')
  const [style, setStyle] = useState<MapStyle>('full')
  const [day, setDay] = useState('')
  const [recap, setRecap] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [period, setPeriod] = useState<Period | null>(null)
  const [draft, setDraft] = useState<Period | null>(null)
  // A print always has its own calendar. Keep a filtered map's active
  // range, edit and playhead independent so returning cannot widen an export.
  const mapMemory = useRef<{
    day: string
    recap: boolean
    period: Period | null
    draft: Period | null
    time: number
  } | null>(null)
  const narrow = useMedia('(max-width: 800px)')
  const reduce = useMedia(motion.media)
  const [panel, setPanel] = useState<'dates' | 'layers' | null>(null)
  const [large, setLarge] = useState(false)
  const [feedback, setFeedback] = useState('')
  const toggleRef = useRef<HTMLButtonElement>(null)
  const chooseRef = useRef<HTMLButtonElement>(null)
  const focusNext = useRef(false)
  const resume = useRef(false)
  const importFocus = useRef(false)
  const album = work?.album ?? cover.album
  const featured = useMemo(() => {
    let best = '',
      len = 0
    album.months.forEach((m, i) => {
      let n = 0,
        prev = 0
      m.dots.forEach((p, k) => {
        const d = 1 + Math.floor(p.at * m.days)
        n = d === prev && m.mapLinks?.[k] ? n + 1 : 0
        if (n > len) {
          best = i + '-' + d
          len = n
        }
        prev = d
      })
    })
    return best
  }, [album])
  const options = useMemo(
    () =>
      album.months.map((m, i) => {
        const days = new Map<number, boolean>()
        m.dots.forEach((d, k) => {
          const n = Math.floor(d.at * m.days) + 1
          days.set(n, !!(days.get(n) || m.mapLinks?.[k]))
        })
        return days.size ? (
          <optgroup label={monthName(m)} key={i}>
            {Array.from(days, ([n, link]) => (
              <option key={n} value={i + '-' + n}>
                {monthName(m) + '.' + pad(n)}
                {link ? t('  ·  軌跡', '  ·  Track') : ''}
              </option>
            ))}
          </optgroup>
        ) : null
      }),
    [album, en],
  )
  const limits = useMemo(() => dateBounds(album), [album])
  const chosen = useMemo(() => {
    if (period) return sliceDates(album, period.from, period.to)
    if (!day) return album
    const [i, d] = day.split('-').map(Number)
    return selectDay(album.months[i], d)
  }, [album, day, period])
  const hasPoints = useMemo(() => chosen.months.some((m) => m.geography?.length), [chosen])
  const single = !!day || !!(period && period.from === period.to)
  const journey = useMemo(() => {
    if (!map) return null
    const result = recap && hasPoints ? makeRecap(chosen) : makeJourney(chosen, single)
    if (period && result.chapters.length === 1) result.bounds = period
    return result
  }, [map, chosen, single, period, recap, hasPoints])
  const rate = map ? speed : 1
  const draftInvalid =
    draft &&
    (!draft.from ||
      !draft.to ||
      draft.from > draft.to ||
      draft.from < limits.from ||
      draft.to > limits.to)
  const unsaved = draft && (draft.from !== period?.from || draft.to !== period?.to)
  const story = useMemo(() => journey ?? makeStory(album), [album, journey])
  const draw = useMemo(
    () => (journey ? mapPainter(journey, en, single, style) : painter(story, en)),
    [journey, en, story, single, style],
  )
  const now = work ? time : journey ? journey.shots[0].end * 0.71 : story.duration
  const { chapter, month, c, complete } = position(story, now)
  const current = useRef(0)
  const [ready, setReady] = useState(false)
  const finished = now >= story.duration
  const encoding = progress !== null

  useLayoutEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-Hant-TW'
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document
      .querySelector('meta[name=theme-color]')
      ?.setAttribute('content', dark ? '#171719' : '#eeeae3')
  }, [en, dark])
  useEffect(() => {
    Promise.all([
      sheetsReady,
      document.fonts.load('800 32px "Manrope Variable"'),
      document.fonts.load('500 30px "IBM Plex Mono"'),
    ]).finally(() => setReady(true))
    const reduced = () => {
      if (motion.matches) play(false)
    }
    const visibility = () => {
      if (document.hidden) play(false)
    }
    const leave = () => {
      clear()
      setLarge(false)
      about.current?.close()
    }
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', visibility)
    motion.addEventListener('change', reduced)
    return () => {
      window.removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', visibility)
      motion.removeEventListener('change', reduced)
      release()
    }
  }, [])
  useLayoutEffect(() => {
    if (ready && !large) draw(canvas.current!, now)
  }, [now, draw, ready, large])
  useEffect(() => {
    if (!playing || !ready || !work) return
    let lastPaint = performance.now()
    let frame = 0,
      last = -1000
    const tick = (ms: number) => {
      const n = Math.min(story.duration, current.current + rate * Math.max(0, (ms - lastPaint) / 1000))
      if (ms - last >= 30 || n === story.duration) {
        seek(n)
        lastPaint = ms
        last = ms
      }
      if (n === story.duration) play(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, work, story, ready, rate])
  useLayoutEffect(() => {
    if (!narrow) setPanel(null)
    // A pending desktop edit must stay discoverable after rotation. Only
    // an explicit dismissal may discard the draft and enable exports.
    else if (map && unsaved && !panel) {
      resume.current = playing
      play(false)
      setPanel('dates')
    }
  }, [narrow, map, unsaved, panel, playing])
  useLayoutEffect(() => {
    if (!focusNext.current) return
    focusNext.current = false
    const target = work ? toggleRef.current : chooseRef.current
    target?.focus({ preventScroll: true })
    if (target && target.getBoundingClientRect().bottom > window.innerHeight)
      target.scrollIntoView({ block: 'nearest' })
  }, [work])

  function stopReading() {
    generation.current++
    worker.current?.terminate()
    worker.current = null
    if (input.current) input.current.value = ''
    setLoading(false)
  }
  function release() {
    stopReading()
    mapMemory.current = null
    write.current?.abort()
    write.current = null
    for (const url of urls.current) URL.revokeObjectURL(url)
    urls.current.clear()
  }
  function clear() {
    focusNext.current = !!work && document.activeElement?.matches(':focus-visible') === true
    setPanel(null)
    setLarge(false)
    setFeedback('')
    release()
    play(false)
    setSpeed(1)
    setWork(null)
    setDay('')
    setRecap(false)
    setPeriod(null)
    setDraft(null)
    setTime(0)
    current.current = 0
    setProgress(null)
    setError('')
    setLoading(false)
  }
  function seek(n: number) {
    current.current = n
    setTime(n)
  }
  function start(next: Work, focus = false) {
    release()
    focusNext.current = focus
    setDay('')
    setRecap(false)
    setPeriod(null)
    setDraft(null)
    setSpeed(1)
    setProgress(null)
    setPanel(null)
    const end = (map ? makeJourney(next.album) : makeStory(next.album)).duration
    setWork(next)
    setLoading(false)
    setError('')
    // WebKit can refresh a long-lived MediaQueryList after the next import starts.
    const reduce = matchMedia(motion.media).matches
    seek(reduce ? end : 0)
    play(!reduce)
    setFeedback(
      (next.sample ? t('範例已載入', 'Sample ready') : t('時間軸已載入', 'Timeline ready')) +
        ' · ' +
        format(end),
    )
  }
  async function load(file: File) {
    if (encoding) return
    // Keep the current player and settings intact until a new album is valid.
    stopReading()
    setError('')
    setFeedback('')
    const focus = importFocus.current
    importFocus.current = false
    if (!file.size) return setError('empty')
    if (file.size > 96 * 1024 * 1024) return setError('size')
    setLoading(true)
    const id = generation.current
    const done = (data: { album?: Album; error?: string }) => {
      if (generation.current !== id) return
      worker.current?.terminate()
      worker.current = null
      setLoading(false)
      if (data.album) start({ album: data.album, sample: false }, focus)
      else setError(data.error ?? 'format')
    }
    try {
      // Passing a File object to a Worker fails on WebKit's opaque file origins.
      const buffer = await file.arrayBuffer()
      if (id !== generation.current) return
      const reader = new Reader()
      worker.current = reader
      reader.onmessage = (e) => done(e.data)
      reader.onerror = (e) => {
        e.preventDefault()
        done({ error: 'reader' })
      }
      reader.onmessageerror = () => done({ error: 'reader' })
      reader.postMessage(buffer, [buffer])
    } catch {
      done({ error: 'reader' })
    }
  }
  // Switching a URL fragment does not reload the app. Keep the existing
  // album and reuse the same view transition as the on-screen switcher.
  const followFragment = useEffectEvent(() => {
    const nextMap = location.hash !== '#prints'
    if (map === nextMap) return
    if (encoding || loading || panel || large || about.current?.open) {
      updateSiteAppearance(en, dark, !map)
      return
    }
    changeView(nextMap)
  })
  useEffect(() => {
    if (!isPages) return
    const sync = () => followFragment()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  function changeView(nextMap: boolean) {
    if (nextMap === map || encoding) return
    const fragment = nextMap ? '' : '#prints'
    if (location.hash !== fragment) updateSiteAppearance(en, dark, !nextMap)
    setError('')
    if (!nextMap) {
      mapMemory.current = day || recap || draft ? { day, recap, period, draft, time } : null
    } else if (mapMemory.current && work) {
      const last = mapMemory.current
      setDay(last.day)
      setRecap(last.recap)
      setPeriod(last.period)
      setDraft(last.draft)
      setMap(true)
      seek(last.time)
      if (last.time >= 30 && last.recap) play(false)
      return
    }
    setDay('')
    setRecap(false)
    setPeriod(null)
    setDraft(null)
    setMap(nextMap)
    if (!work) return
    const next = nextMap ? makeJourney(album) : makeStory(album)
    const prev = position(story, time)
    const idx = album.months.findIndex((m) => m.year === prev.month.year && m.month === prev.month.month)
    const page = next.chapters[Math.floor(idx / 15)]
    const start = page.starts[idx % 15]
    const end = page.starts[(idx % 15) + 1] ?? page.finish
    seek(
      prev.complete && !day && !recap && !period
        ? page.end - (page.end === next.duration ? 0 : 0.01)
        : start + (day || recap || period ? 0.4 : prev.progress) * (end - start),
    )
  }
  function playSelection(data: Album, one: boolean, summary: boolean) {
    const reduce = matchMedia(motion.media).matches
    setError('')
    seek(reduce ? (summary ? 30 : makeJourney(data, one).duration) : 0)
    play(!reduce)
  }
  function changeEdit(summary: boolean) {
    if (!work || !map || recap === summary || encoding) return
    setRecap(summary)
    playSelection(chosen, single, summary)
  }
  function applyRange() {
    if (!draft || draftInvalid) return
    const data = sliceDates(album, draft.from, draft.to)
    if (!data.points) {
      setError('noDates')
      return
    }
    setPeriod(draft)
    setPanel(null)
    setDay('')
    playSelection(data, draft.from === draft.to, recap)
  }
  function changeDay(value: string) {
    if (!work || !map) return
    if (value === 'range') {
      play(false)
      setError('')
      setDraft(period ?? limits)
      return
    }
    setDraft(null)
    setPeriod(null)
    if (value === 'featured') value = featured
    const [i, n] = value.split('-').map(Number)
    setDay(value)
    setPanel(null)
    playSelection(value ? selectDay(album.months[i], n) : album, !!value, recap)
  }
  function toggle() {
    if (finished) seek(0)
    play(!playing)
  }
  function download(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob)
    urls.current.add(url)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.append(a)
    a.click()
    a.remove()
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
      urls.current.delete(url)
    }, 30000)
  }
  function savePrint() {
    const page = document.createElement('canvas')
    page.width = 1080
    page.height = 1920
    draw(page, map ? now : c.end - 0.001)
    const id = generation.current
    page.toBlob((blob) => {
      if (id !== generation.current) return
      if (blob)
        download(
          blob,
          (map ? 'Routeprint-Map' : 'Routeprint-Monthly-Prints') +
            (story.chapters.length > 1 ? '-' + pad(chapter + 1) : '') +
            '.png',
        )
      else setError('print')
    })
  }
  async function saveFilm() {
    if (write.current) {
      write.current.abort()
      return
    }
    play(false)
    setError('')
    setProgress(0)
    const token = new AbortController()
    write.current = token
    try {
      const result = await renderVideo({
        duration: story.duration,
        draw,
        signal: token.signal,
        progress: (p) => {
          if (write.current === token) setProgress(p)
        },
      })
      if (!token.signal.aborted && write.current === token)
        download(
          result.blob,
          (recap ? 'Routeprint-Recap-30s.' : map ? 'Routeprint-Map.' : 'Routeprint-Timeline.') +
            result.ext,
        )
    } catch (e) {
      if (write.current === token && !token.signal.aborted)
        setError(e instanceof DOMException && e.name === 'AbortError' ? 'hidden' : 'video')
    } finally {
      if (write.current === token) {
        write.current = null
        setProgress(null)
      }
    }
  }
  function jump(direction: number) {
    if (journey && recap) {
      const target =
        complete && direction === -1 ? journey.shots.length - 2 : position(story, time).index + direction
      const shot = journey.shots[target]
      play(false)
      seek(shot ? shot.start + (shot.lead ?? 0) : target < 0 ? 0 : story.duration)
      return
    }
    if (day) {
      const days = album.months.flatMap((m, i) => [
        ...new Set(m.dots.map((d) => i + '-' + (1 + Math.floor(d.at * m.days)))),
      ])
      const next = days[days.indexOf(day) + direction]
      if (next) changeDay(next)
      return
    }
    const chapters = story.chapters
    const frames = chapters.flatMap((page) =>
      page.starts.map(
        (start, i) => start + ((page.starts[i + 1] ?? page.finish) - start) * (map ? 0.02 : 0.73),
      ),
    )
    const pos = position(story, time)
    const n = pos.chapter * 15 + pos.index
    const target = pos.complete && direction === -1 ? n : n + direction
    play(false)
    const next = frames[target]
    const start = story.chapters.flatMap((page) => page.starts)[target]
    const shot = journey?.shots.find((s) => s.start === start)
    seek(target < 0 ? 0 : shot ? shot.start + (shot.lead ?? 0) : (next ?? story.duration))
  }
  const problems: Record<string, string> = {
    size: t('檔案過大。此試映版支援 96 MB 以內的 JSON。', 'Choose an export of 96 MB or less.'),
    noDates: t(
      '這段期間沒有可用的定位，請改選其他日期。',
      'No locations in this period. Try other dates.',
    ),
    span: t('這份紀錄的時間跨度過長。', 'This time range is too long for this preview.'),
    reader: t(
      '瀏覽器無法啟動本機讀取，請改用新版 Safari 或 Chrome。',
      'Local processing failed. Try a current version of Safari or Chrome.',
    ),
    empty: t('檔案中沒有可播放的時間軸紀錄。', 'No playable records were found.'),
    video: t('影片編碼未完成，仍可儲存圖片。', 'Video encoding failed. You can still save the image.'),
    hidden: t(
      '切換分頁已中止匯出。請保持頁面開啟後再試一次。',
      'Export stopped. Keep this tab visible and try again.',
    ),
    print: t('無法儲存海報，請重試。', 'Could not save the print. Please try again.'),
  }
  const label = playing ? t('暫停', 'Pause') : finished ? t('重新播放', 'Play again') : t('播放', 'Play')
  function choose(e: React.MouseEvent<HTMLButtonElement>) {
    importFocus.current = e.detail === 0
    input.current?.click()
  }
  function openDates() {
    resume.current = playing
    play(false)
    setError('')
    setDraft(period)
    setPanel('dates')
  }
  function dismiss() {
    if (panel === 'dates') {
      setDraft(period)
      setError('')
      if (resume.current && !finished) play(true)
    }
    setPanel(null)
  }
  const video = supportsVideo()
  const switcher = (
    <div className="glass timeline-switch" role="group" aria-label={t('呈現方式', 'View')}>
      <button
        data-id="map"
        aria-pressed={map}
        disabled={encoding || loading}
        onClick={() => changeView(true)}
      >
        <Icon name="map" size={18} />
        {t('地圖', 'Map')}
      </button>
      <button
        data-id="prints"
        aria-pressed={!map}
        disabled={encoding || loading}
        onClick={() => changeView(false)}
      >
        <Icon name="contour" size={18} />
        {t('月印', 'Prints')}
      </button>
    </div>
  )
  const styles = map && (
    <div role="group" aria-label={t('底圖樣式', 'Map style')} className="map-styles">
      {(['full', 'outline', 'blocks'] as const).map((s, i) => (
        <button
          key={s}
          type="button"
          disabled={encoding}
          aria-pressed={style === s}
          data-id={s}
          onClick={() => {
            setStyle(s)
            setPanel(null)
          }}
          title={
            [
              t('衛星影像與路網', 'Satellite and streets'),
              t('海岸、河川與主要道路', 'Coasts, rivers and main roads'),
              t('道路圍成的街廓', 'Street blocks'),
            ][i]
          }
        >
          <Icon name={(['layers', 'contour', 'geometry'] as const)[i]} size={17} />
          {[t('完整', 'Full'), t('輪廓', 'Outline'), t('地塊', 'Blocks')][i]}
        </button>
      ))}
    </div>
  )
  const dateControls = (
    <>
      <div className="day-filter">
        <label htmlFor="day">{t('播放範圍', 'Play')}</label>
        <select
          id="day"
          data-id="day"
          aria-label={t('播放範圍', 'Playback dates')}
          value={draft ? 'range' : day}
          onChange={(e) => changeDay(e.target.value)}
          disabled={encoding}
        >
          <option value="">{t('全部紀錄', 'All dates')}</option>
          <option value="range">{t('自訂日期區間', 'Custom date range')}</option>
          {featured && <option value="featured">{t('最長連續軌跡日', 'Longest sampled track')}</option>}
          {options}
        </select>
        <Icon name="down" size={16} />
      </div>
      {draft && (
        <>
          <form
            className="date-range"
            onSubmit={(e) => {
              e.preventDefault()
              applyRange()
            }}
          >
            {(['from', 'to'] as const).map((key) => (
              <label key={key}>
                <span>{key === 'from' ? t('開始日期', 'From') : t('結束日期', 'To')}</span>
                <input
                  data-id={key}
                  type="date"
                  required
                  disabled={encoding}
                  min={limits.from}
                  max={limits.to}
                  value={draft[key]}
                  onChange={(e) => {
                    setDraft({ ...draft, [key]: e.target.value })
                    setError('')
                  }}
                />
              </label>
            ))}
            <button type="submit" disabled={!!draftInvalid || encoding} data-id="apply-range">
              {t('套用', 'Apply')}
            </button>
          </form>
          {draftInvalid && (
            <div className="date-note" role="status">
              {draft.from > draft.to
                ? t('結束日期不能早於開始日期。', 'End date must follow the start date.')
                : t('請選擇有效日期。', 'Choose dates within your timeline.')}
            </div>
          )}
          {error === 'noDates' && (
            <div className="date-note" role="alert">
              {problems.noDates}
            </div>
          )}
          {unsaved && !draftInvalid && error !== 'noDates' && (
            <div className="date-note" role="status">
              {t('按「套用」後更新播放和匯出範圍。', 'Apply to update playback and export.')}
            </div>
          )}
        </>
      )}
    </>
  )
  const enlarge = (
    <button
      className="enlarge"
      data-id="enlarge"
      disabled={!ready || encoding || loading}
      aria-haspopup="dialog"
      onClick={() => setLarge(true)}
      aria-label={t('放大預覽', 'Expand preview')}
      title={t('放大預覽', 'Expand preview')}
    >
      <Icon name="enlarge" size={19} />
      {!narrow && t('放大', 'Expand')}
    </button>
  )
  const replaceFile = (
    <button
      onClick={choose}
      disabled={loading || encoding}
      data-id="replace"
      className="link replace"
      aria-label={t('選擇另一份檔案', 'Choose another file')}
    >
      <Icon name="folder" size={19} />
      {loading
        ? t('整理中', 'Reading')
        : narrow
          ? t('換檔', 'File')
          : work?.sample
            ? t('選擇我的檔案', 'Choose my file')
            : t('換一份檔案', 'Change file')}
    </button>
  )
  const layersButton = (
    <button
      data-id="layers"
      className="layer-trigger"
      disabled={encoding || loading}
      title={t('底圖樣式', 'Map style')}
      aria-expanded={panel === 'layers'}
      aria-haspopup="dialog"
      onClick={() => setPanel('layers')}
    >
      <Icon name="layers" size={17} />
      <span>
        {work
          ? { full: t('完整', 'Full'), outline: t('輪廓', 'Outline'), blocks: t('地塊', 'Blocks') }[
              style
            ]
          : t('底圖', 'Style')}
      </span>
      {work && <Icon name="down" size={14} />}
    </button>
  )
  const activeTitle =
    period && single
      ? period.from.replaceAll('-', '.')
      : day
        ? monthName(month) + '.' + pad(Number(day.split('-')[1]))
        : complete
          ? recap
            ? range(chosen.months)
            : range(c.months)
          : monthName(month)
  const compactRange = day
    ? activeTitle
    : period
      ? period.from === period.to
        ? period.from.replaceAll('-', '.')
        : period.from.slice(0, 4) === period.to.slice(0, 4)
          ? period.from.replaceAll('-', '.') + ' – ' + period.to.slice(5).replaceAll('-', '.')
          : period.from.slice(2).replaceAll('-', '.') + ' – ' + period.to.slice(2).replaceAll('-', '.')
      : range(album.months)
  const notice = error && error !== 'noDates' && (
    <div role="alert" className="read-error">
      <span>
        {problems[error] ??
          t(
            '無法辨識檔案，請選擇 Google 地圖匯出的時間軸 JSON。',
            'Choose a valid Google Maps Timeline JSON export.',
          )}
      </span>
      <button
        className="link"
        onClick={() => setError('')}
        aria-label={t('關閉訊息', 'Dismiss message')}
      >
        <Icon name="back" size={17} />
      </button>
    </div>
  )
  const privacy = (
    <p className="privacy">
      {lock}
      {t('只在這台裝置處理，不會上傳檔案。', 'Processed on this device. No uploads.')}
    </p>
  )
  return (
    <div
      className="studio timeline"
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (large || panel || about.current?.open || encoding) return
        importFocus.current = false
        const file = e.dataTransfer.files[0]
        if (file) load(file)
      }}
    >
      <div className="folio-bg" aria-hidden="true" />
      <div role="status" className="sr-only" aria-live="polite">
        {loading ? t('正在整理…', 'Reading…') : feedback}
      </div>
      <input
        hidden
        type="file"
        aria-label={t('選擇時間軸檔案', 'Choose a Timeline export')}
        ref={input}
        accept=".json,application/json"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          if (file) load(file)
        }}
      />
      <header className="mast">
        <SiteBrand
          timeline
          en={en}
          dark={dark}
          keepOpen={!!work && !work.sample}
          busy={encoding || loading}
        />
        {!narrow && switcher}
        <div className="glass tools">
          <button
            disabled={encoding}
            data-id="language"
            onClick={() => {
              english(!en)
              updateSiteAppearance(!en, dark)
            }}
            title={t('Switch to English', '切換至繁體中文')}
          >
            {en ? '繁中' : 'EN'}
          </button>
          <i />
          <button
            data-id="theme"
            aria-label={t('切換明暗', 'Toggle theme')}
            onClick={() => {
              setDark(!dark)
              updateSiteAppearance(en, !dark)
            }}
          >
            <Icon name={dark ? 'sun' : 'moon'} size={19} />
          </button>
          <i />
          <button
            data-id="info"
            aria-label={t('使用說明', 'Help')}
            onClick={() => {
              play(false)
              about.current?.showModal()
            }}
          >
            <Icon name="info" size={20} />
          </button>
        </div>
      </header>

      {narrow && (
        <div className="view-tools">
          {work ? replaceFile : map ? layersButton : <span />}
          {switcher}
          {enlarge}
        </div>
      )}
      <main className={'exhibit' + (work ? ' active' : '')}>
        <div className="artboard">
          <div className="print-mount mounted">
            <button
              className="paper"
              aria-label={
                work
                  ? label
                  : reduce
                    ? t('查看範例作品', 'View example')
                    : t('播放示範動畫', 'Play example')
              }
              disabled={encoding || loading}
              onClick={(e) => (work ? toggle() : start(cover, e.detail === 0))}
            >
              <canvas
                data-id="movie"
                width="1080"
                height="1920"
                ref={canvas}
                role="img"
                aria-label={map ? t('地圖回放', 'Map playback') : t('月印海報', 'Monthly prints')}
              />
            </button>
          </div>
        </div>
        <section className="folio-copy">
          {!work ? (
            <>
              <div className="welcome">
                <h1>Timeline</h1>
                <p className="lead-in">
                  {map
                    ? t('跟著光點，重走那一天。', 'Follow the light back through your travels.')
                    : t('走過的地方，每月留下一枚印記。', 'A print for each month of your travels.')}
                </p>
                <p className="instructions">
                  {reduce
                    ? t(
                        '選擇或拖入 Google 地圖時間軸 JSON。已開啟減少動態效果，會先顯示完整作品。',
                        'Choose or drop a Google Maps Timeline JSON. With Reduce Motion on, the finished artwork opens first.',
                      )
                    : t(
                        '選擇 Google 地圖匯出的時間軸 JSON，或將檔案拖到這裡，動畫就會開始播放。',
                        'Choose your Google Maps Timeline JSON or drop it here. The animation starts automatically.',
                      )}
                </p>
                {!narrow && styles}
                <div className="intro-actions">
                  <button
                    className="primary"
                    ref={chooseRef}
                    data-id="choose"
                    onClick={choose}
                    disabled={loading}
                  >
                    <Icon name="plus" size={21} />
                    {loading ? t('正在整理…', 'Reading…') : t('選擇檔案', 'Choose file')}
                  </button>
                  <button
                    className="link"
                    data-id="sample"
                    onClick={(e) => start(cover, e.detail === 0)}
                    disabled={loading}
                  >
                    <Icon name={reduce ? 'eye' : 'play'} size={17} />
                    {reduce ? t('查看範例', 'View sample') : t('播放範例', 'Play sample')}
                  </button>
                </div>
                {privacy}
                {notice}
                {loading && (
                  <button className="link" onClick={clear}>
                    {t('取消', 'Cancel')}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              {notice}
              <div className="film-title">
                <div className="series">
                  <span>Timeline</span>
                  {work.sample && <span>{t('範例', 'Sample')}</span>}
                  {!narrow && enlarge}
                </div>
                <h1>{activeTitle}</h1>
                <div className="caption">
                  {map
                    ? recap
                      ? t('總回顧', 'Recap')
                      : t('地圖回放', 'Map playback')
                    : t('每月一印', 'Monthly prints')}
                  <span aria-hidden="true">·</span>
                  {single
                    ? t('單日', 'One day')
                    : period
                      ? period.from + ' — ' + period.to
                      : chosen.months.length +
                        ' ' +
                        t('個月', chosen.months.length === 1 ? 'month' : 'months')}
                  {story.chapters.length > 1 &&
                    t(
                      '第 ' + (chapter + 1) + ' / ' + story.chapters.length + ' 頁',
                      'Page ' + (chapter + 1) + ' of ' + story.chapters.length,
                    )}
                </div>
              </div>
              {map && (
                <>
                  {narrow && (
                    <div className="quick-options">
                      <button
                        data-id="dates"
                        aria-label={
                          t('播放範圍', 'Playback dates') +
                          ' · ' +
                          (period ? period.from + ' – ' + period.to : compactRange)
                        }
                        aria-expanded={panel === 'dates'}
                        aria-haspopup="dialog"
                        disabled={encoding || loading}
                        onClick={openDates}
                      >
                        <Icon name="calendar" size={17} />
                        {work.sample && <span className="sample-flag">{t('範例', 'Sample')}</span>}
                        <span className="compact-period">{compactRange}</span>
                        <Icon name="down" size={14} />
                      </button>
                      {layersButton}
                    </div>
                  )}
                  <div className="edit-row">
                    <div className="edits" role="group" aria-label={t('播放方式', 'Playback mode')}>
                      <button
                        data-id="chronological"
                        aria-pressed={!recap}
                        onClick={() => changeEdit(false)}
                        disabled={encoding}
                      >
                        {t('依序播放', 'Chronological')}
                      </button>
                      <button
                        data-id="recap"
                        aria-pressed={recap}
                        onClick={() => changeEdit(true)}
                        disabled={encoding || !hasPoints}
                      >
                        {t('30 秒總回顧', '30s recap')}
                      </button>
                    </div>

                    <label className="speed-control">
                      <span>{t('預覽', 'Preview')}</span>
                      <select
                        data-id="speed"
                        value={speed}
                        aria-label={t('預覽速度，不影響匯出', 'Preview speed only, not export')}
                        disabled={encoding}
                        onChange={(e) => setSpeed(+e.target.value)}
                      >
                        {[0.5, 1, 1.5, 2].map((v) => (
                          <option key={v} value={v}>
                            {v}×
                          </option>
                        ))}
                      </select>
                      <Icon name="down" size={14} />
                    </label>
                  </div>
                  {!narrow && (
                    <>
                      {dateControls}
                      {styles}
                    </>
                  )}
                </>
              )}
              <div className="transport glass">
                <div className="seek">
                  <span>{format(now)}</span>
                  <input
                    type="range"
                    className="slider"
                    style={{ '--fill': (time * 100) / story.duration + '%' } as CSSProperties}
                    min={0}
                    max={story.duration}
                    step=".01"
                    value={time}
                    data-id="scrub"
                    aria-label={t('播放進度', 'Playback position')}
                    aria-valuetext={format(now)}
                    onChange={(e) => {
                      play(false)
                      seek(e.currentTarget.valueAsNumber)
                    }}
                  />
                  <span>{format(story.duration)}</span>
                </div>
                <div className="buttons">
                  <button
                    data-id="replay"
                    title={t('從頭播放', 'Replay')}
                    aria-label={t('從頭播放', 'Replay')}
                    onClick={() => {
                      seek(0)
                      play(true)
                    }}
                  >
                    <Icon name="reset" size={19} />
                  </button>
                  <button
                    aria-label={
                      recap
                        ? t('上一段', 'Previous scene')
                        : day
                          ? t('上一天', 'Previous day')
                          : t('上個月', 'Previous month')
                    }
                    onClick={() => jump(-1)}
                    className="previous"
                  >
                    <Icon name="down" size={20} />
                  </button>
                  <button
                    className="play"
                    ref={toggleRef}
                    data-id="toggle"
                    data-playing={playing}
                    aria-label={label}
                    title={label}
                    onClick={toggle}
                  >
                    <Icon name={playing ? 'pause' : 'play'} size={23} />
                  </button>
                  <button
                    aria-label={
                      recap
                        ? t('下一段', 'Next scene')
                        : day
                          ? t('下一天', 'Next day')
                          : t('下個月', 'Next month')
                    }
                    onClick={() => jump(1)}
                    className="next"
                  >
                    <Icon name="down" size={20} />
                  </button>
                  <button
                    data-id="end"
                    aria-label={
                      map ? t('旅程全覽', 'Journey overview') : t('看完整月印', 'View full print')
                    }
                    title={map ? t('旅程全覽', 'Journey overview') : t('看完整月印', 'View full print')}
                    onClick={() => {
                      play(false)
                      seek(c.end === story.duration ? c.end : c.end - 0.01)
                    }}
                  >
                    <Icon name="overview" size={21} />
                  </button>
                </div>
              </div>
              <div className="export-actions">
                {video && (
                  <button
                    className="primary"
                    data-id="save-film"
                    onClick={saveFilm}
                    disabled={loading || !ready || (!!unsaved && !encoding)}
                  >
                    <Icon name={encoding ? 'back' : 'film'} size={19} />
                    {encoding
                      ? t('取消 ', 'Cancel ') + Math.round(progress * 100) + '%'
                      : recap
                        ? t('儲存 30 秒影片', 'Save 30s video')
                        : t('儲存影片', 'Save video')}
                  </button>
                )}
                <button
                  className={video ? 'secondary' : 'primary'}
                  data-id="save-print"
                  disabled={loading || !ready || !!unsaved}
                  onClick={savePrint}
                >
                  <Icon name="photoSave" size={19} />
                  {map
                    ? t('儲存畫面', 'Save frame')
                    : story.chapters.length > 1
                      ? t('儲存本頁', 'Save page')
                      : t('儲存月印', 'Save print')}
                </button>
              </div>

              <div className="under">
                {!narrow && replaceFile}
                <span className="sharing">
                  {map
                    ? narrow
                      ? t('倍速僅供預覽 · 分享前請確認行蹤', 'Preview speed only · Check locations')
                      : t('分享前請確認行蹤', 'Check locations before sharing')
                    : t('月印隱藏地名', 'Place names hidden')}
                </span>
                <button onClick={clear} data-id="clear" className="link">
                  {t('清除', 'Clear')}
                </button>
              </div>
              <div className="notation">
                {map ? (
                  !narrow && (
                    <span>
                      {recap
                        ? t(
                            '倍速僅供預覽，總回顧固定匯出 30 秒。',
                            'Speed affects preview only. The recap exports at 30 seconds.',
                          )
                        : t(
                            '倍速僅供預覽。地名代表鄰近地區。',
                            'Speed affects preview only. Names indicate nearby areas.',
                          )}
                    </span>
                  )
                ) : (
                  <span>
                    {t(
                      '從正上方順時針讀日期。藍點是位置，朱紅圈越大，停留越久。',
                      'Read clockwise from the top. Blue dots mark locations. Larger red rings mean longer stops.',
                    )}
                  </span>
                )}
                {album.skipped > 0 && (
                  <span>{t('已略過不完整的紀錄。', 'Incomplete entries were skipped.')}</span>
                )}
              </div>
            </>
          )}
        </section>
      </main>
      {narrow && panel && (
        <OptionSheet
          title={panel === 'dates' ? t('播放範圍', 'Playback dates') : t('底圖樣式', 'Map style')}
          close={t('關閉', 'Close')}
          onDismiss={dismiss}
        >
          {panel === 'dates' ? dateControls : styles}
        </OptionSheet>
      )}
      {large && (
        <DetailView
          en={en}
          time={now}
          label={label}
          playing={playing}
          total={story.duration}
          onDismiss={() => setLarge(false)}
          onToggle={work ? toggle : undefined}
          seek={(value) => {
            play(false)
            seek(value)
          }}
          draw={draw}
        />
      )}
      {drag && !panel && !large && !encoding && (
        <div className="drop">
          {reduce ? t('放開即可查看', 'Drop to view') : t('放開即可播放', 'Drop to play')}
        </div>
      )}
      <dialog
        ref={about}
        className="glass sheet timeline-help"
        aria-labelledby="help-title"
        onClick={(e) => {
          if (e.target === about.current) about.current.close()
        }}
      >
        <div className="row sheet-head">
          <h2 id="help-title">{t('關於 Timeline', 'About Timeline')}</h2>
          <button aria-label={t('關閉', 'Close')} onClick={() => about.current?.close()}>
            <Icon name="back" />
          </button>
        </div>
        <div className="body-copy">
          <strong>{t('如何取得時間軸檔案？', 'How to export your Timeline')}</strong>
          <p>
            {t(
              'iPhone · Google 地圖 → 個人頭像 → 設定 → 個人內容 → 匯出時間軸資料。',
              'iPhone · Google Maps → Profile → Settings → Personal content → Export timeline data.',
            )}
          </p>
          <p>
            {t(
              'Android · 系統設定 → 位置 → 定位服務 → 時間軸 → 匯出時間軸資料。',
              'Android · Settings → Location → Location services → Timeline → Export Timeline data.',
            )}
          </p>
          <strong>{t('如何製作回顧？', 'Making a recap')}</strong>
          <p>
            {t(
              '「依序播放」會按日期前進。選「30 秒總回顧」會依時間、移動距離、地區和紀錄密度精選最多六段，最後顯示整段期間的足跡。在手機上點作品下方的日期，即可選「自訂日期區間」。按「套用」會包含起訖兩天。',
              'Chronological plays records in order. The 30-second recap selects up to six moments by date, distance, region and data density, then shows the whole period. On a phone, tap the dates below the artwork to choose a custom range. Apply includes both dates.',
            )}
          </p>
          <p>
            {t(
              '預覽速度只影響播放，不改變影片長度。跨區時鏡頭拉遠，移到下一處再拉近。鏡頭的移動不代表實際行進路線。',
              'Preview speed leaves the exported duration unchanged. Between areas the camera zooms out, moves and zooms in. Camera motion does not represent a recorded route.',
            )}
          </p>
          <strong>{t('地圖怎麼看？', 'Reading the map')}</strong>
          <p>
            {t(
              '金色光點依時間前進，會在部分連續路段放慢並拉近。線段是定位點之間的線性內插，沒有比對道路。取樣中斷時分開顯示，亮圈代表停留。地名是鄰近地區的參考，無法確認造訪過哪一家店。',
              'The light slows down on selected tracks. Strokes interpolate between fixes without road matching. Gaps stay disconnected. Rings mark stops. Labels identify nearby areas and do not confirm a visit to a named place.',
            )}
          </p>
          <p>
            {t(
              '「播放範圍」可選一天細看，有連續取樣的日期標示「軌跡」。臺灣以外的底圖較概略。地圖模式的「儲存畫面」會下載目前畫格。',
              'Choose a day under Play. Days with continuous samples are marked Track. Detail outside Taiwan is more limited. Save frame captures the current map.',
            )}
          </p>
          <strong>{t('每一枚月印怎麼讀？', 'Reading a print')}</strong>
          <p>
            {t(
              '從正上方順時針讀日期，外圈刻度越長，紀錄越密集。細弧連接日期與停留點，朱紅圈越大，停留越久。藍點是記錄到的位置。深藍短線只連接同一段移動中相隔五分鐘內、沒有明顯跳點的相鄰位置。紀錄不足就留白。',
              'Read days clockwise from the top. Longer ticks mean denser records. Fine arcs link dates to stops. Larger red rings mean longer stays. Blue dots mark recorded positions. Short dark strokes join nearby samples at most five minutes apart in the same movement. Gaps stay blank.',
            )}
          </p>
          <p>
            {t(
              '每月各自取景，北向上。每 15 個月一頁。動畫為無聲影片，啟用「減少動態效果」時會先顯示末幀。',
              'Each north-up month is scaled independently, up to 15 months per page. Playback is silent. Reduce Motion opens the final print first.',
            )}
          </p>
          <p>
            {t(
              '只在瀏覽器內讀取。清除或離開會釋放資料。地圖會顯示日期、時間、地名與位置，分享前請檢查行蹤。月印隱去地名，仍可能從形狀推測位置。',
              'Files are processed locally. Leaving or clearing releases the data. Map dates, times, labels and locations can reveal your movements. Prints omit place names but shapes can still be identifiable. Share with care.',
            )}
          </p>
          <p>
            © OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright
            <br />
            Made with Natural Earth · naturalearthdata.com
          </p>
          <p>
            {t(
              '完整模式採用經調色的歷史衛星合成影像。北臺灣解析度較高，其他區域以概覽為主。地塊由道路圍成，僅呈現街廓。',
              'Full uses a tinted historical satellite mosaic. Resolution is highest in northern Taiwan. Blocks are formed by roads, not land ownership boundaries.',
            )}
          </p>
          <p>
            EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus
            Sentinel data 2016 &amp; 2017) · CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/
            <br />
            <button
              className="link"
              data-id="atlas"
              onClick={() => download(atlasDownload(), 'Routeprint-Taiwan-ODbL.json')}
            >
              {t('下載臺灣底圖資料', 'Download Taiwan map data')}
            </button>
          </p>
          <details>
            <summary>{t('字型與程式授權', 'Fonts and licenses')}</summary>
            <pre>{licenses}</pre>
          </details>
        </div>
      </dialog>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
