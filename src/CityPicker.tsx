import { useEffect, useRef, useState } from 'react'
import type { Place, Point, Stops, RouteProvider } from './trip'
import { places } from './trip'
import { locationDetail } from './i18n'
import { CityMap } from './CityMap'
import { Icon } from './icons'
import './picker.css'

type Props = {
  field: keyof Stops
  en: boolean
  dark: boolean
  current: Stops
  provider: RouteProvider
  pending: boolean
  problem: string
  change: (p: Place | null) => void
  clearProblem: () => void
}

const xy = (p: Place): Point => [p.lon, p.lat]
const match = (a: Place, b: Place | null) =>
  !!b && (a.id === b.id || (Math.abs(a.lat - b.lat) < 0.00002 && Math.abs(a.lon - b.lon) < 0.00002))
export function CityPicker({
  field,
  en,
  dark,
  current,
  provider,
  change,
  pending,
  problem,
  clearProblem,
}: Props) {
  const [center, setCenter] = useState<Place | null>(null)
  const [text, setText] = useState('')
  const [inputting, compose] = useState(false)
  const [rows, setRows] = useState<Place[]>([])
  const [searched, setSearched] = useState('')
  const [error, setError] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const q = text.trim()
  const other = field === 'to' ? current.from : current.to
  const active = current[field]
  const unavailable = (p: Place) => match(p, other) || (field === 'via' && match(p, current.from))
  const candidates: Place[] = q
    ? searched === q
      ? rows
      : []
    : places.filter((p) => field !== 'via' || !unavailable(p))
  const [index, highlight] = useState(-1)
  const label = tr('搜尋地標、捷運站或地址', 'Search places, stations or addresses')
  function mapAt(point: Place | null) {
    setCenter(point)
    clearProblem()
    if (!point) requestAnimationFrame(() => input.current?.focus())
  }
  useEffect(() => {
    highlight(-1)
    if (list.current) list.current.scrollTop = 0
    if (!q || inputting) return
    const request = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const result = await fetch('/api/search?q=' + encodeURIComponent(q), { signal: request.signal })
        if (!result.ok) throw Error()
        const data: Place[] = await result.json()
        if (!request.signal.aborted) {
          setRows(data)
          setError(false)
          setSearched(q)
        }
      } catch {
        if (!request.signal.aborted) {
          setRows([])
          setError(true)
          setSearched(q)
        }
      }
    }, 175)
    return () => {
      clearTimeout(timer)
      request.abort()
    }
  }, [q, inputting])
  const markers = [current.from, current.to, ...(current.via ? [current.via] : [])]
  return (
    <div className="city-picker" aria-busy={pending}>
      <div inert={pending}>
        <div className="pick-modes" role="group" aria-label={tr('選點方式', 'Location input')}>
          <button data-id="find" aria-pressed={!center} onClick={() => mapAt(null)}>
            <Icon name="search" size={17} />
            {tr('搜尋地點', 'Search')}
          </button>
          <button
            data-id="map-pick"
            aria-pressed={!!center}
            onClick={() =>
              mapAt(center ?? (candidates[0] && q ? candidates[0] : (active ?? current.from)))
            }
          >
            <Icon name="map" size={17} />
            {tr('地圖選點', 'Pick on map')}
          </button>
        </div>
        {center ? (
          <CityMap
            en={en}
            dark={dark}
            center={xy(center)}
            centerName={center.name}
            markers={markers}
            onSelect={(lon, lat, name) =>
              change(
                name === center.name &&
                  Math.abs(center.lon - lon) < 0.000001 &&
                  Math.abs(center.lat - lat) < 0.000001
                  ? center
                  : {
                      id: 'pin-' + lon + '-' + lat,
                      name,
                      en: name,
                      lon,
                      lat,
                      source: 'pin',
                      detail: tr('地圖選點', 'Map pin'),
                    },
              )
            }
          />
        ) : (
          <>
            <div className="lookup">
              <Icon name="search" size={19} />
              <input
                data-id="search"
                placeholder={label}
                aria-label={label}
                ref={input}
                maxLength={80}
                autoComplete="off"
                enterKeyHint="search"
                spellCheck={false}
                value={text}
                onCompositionStart={() => compose(true)}
                onCompositionEnd={() => compose(false)}
                onChange={(e) => {
                  clearProblem()
                  setText(e.target.value)
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || pending) return
                  if (e.key === 'Enter' && q) {
                    const selected = candidates[index] ?? candidates.find((p) => !unavailable(p))
                    if (selected && !unavailable(selected)) change(selected)
                  }
                  if (['ArrowDown', 'ArrowUp'].includes(e.key) && candidates.length) {
                    e.preventDefault()
                    const delta = e.key === 'ArrowDown' ? 1 : -1
                    let next = index < 0 && delta < 0 ? 0 : index
                    for (let n = 0; n < candidates.length; n++) {
                      next = (next + delta + candidates.length) % candidates.length
                      if (!unavailable(candidates[next])) break
                    }
                    highlight(next)
                    list.current?.children[next]?.scrollIntoView({ block: 'nearest' })
                  }
                }}
              />
              {text && (
                <button
                  onClick={() => {
                    setText('')
                    clearProblem()
                    input.current?.focus()
                  }}
                  aria-label={tr('清除搜尋', 'Clear search')}
                >
                  <Icon name="back" size={16} />
                </button>
              )}
            </div>
            <div className="pick-meta" aria-live="polite">
              <span>{tr('台北市', 'Taipei City')}</span>
              <span>
                {!q
                  ? tr('精選地點', 'Featured')
                  : q !== searched
                    ? tr('搜尋中…', 'Searching…')
                    : tr('搜尋結果', 'Results')}
              </span>
            </div>
            <div className="place-list" ref={list}>
              {candidates.map((p, i) => {
                const locked = unavailable(p)
                const name = tr(p.name, p.en)
                const sub = p.source
                  ? [p.district, en && p.en !== p.name ? p.name : p.kind].filter(Boolean).join(' · ')
                  : locationDetail(p, en ? 'en' : 'zh')
                return (
                  <div key={p.id} className={'place-row' + (index === i ? ' focused' : '')}>
                    <button
                      className="select-place"
                      data-place={p.id}
                      disabled={locked || pending}
                      onClick={() => change(p)}
                      aria-current={match(p, active)}
                      title={name}
                    >
                      <Icon name="pin" size={19} />
                      <span>
                        <strong>{name}</strong>
                        <small>{sub}</small>
                      </span>
                      {locked ? (
                        <small>{tr('已選', 'In use')}</small>
                      ) : match(p, active) ? (
                        <Icon name="tick" size={18} />
                      ) : null}
                    </button>
                    <button
                      className="locate-place"
                      onClick={() => mapAt(p)}
                      title={tr('在地圖上查看', 'View on map')}
                      aria-label={tr('在地圖上查看 ', 'View on map ') + name}
                    >
                      <Icon name="target" size={17} />
                    </button>
                  </div>
                )
              })}
              {q && searched === q && !candidates.length && (
                <div className="empty-places" role="status">
                  {error
                    ? tr('搜尋服務暫時無法使用', 'Search is unavailable')
                    : tr('在台北市找不到這個地點', 'No match in Taipei City')}
                  <button className="simple" onClick={() => mapAt(active ?? current.from)}>
                    {tr('改用地圖選點', 'Pick on the map')}
                  </button>
                </div>
              )}
            </div>
            {field === 'via' && current.via && (
              <button className="simple no-stop" onClick={() => change(null)}>
                {tr('改走原路', 'Use direct route')}
                <Icon name="back" size={16} />
              </button>
            )}
          </>
        )}
      </div>
      {(pending || problem) && (
        <div role="status" className="route-message">
          {pending ? tr('正在規劃步行路線…', 'Planning your walk…') : problem}
        </div>
      )}
      <div className="pick-credit">
        {provider === 'geoapify'
          ? tr('選定後將座標送至 Geoapify 算路', 'Selected coordinates are sent to Geoapify')
          : tr('台北市開放資料 · 自架步行路網', 'Taipei open data · Local routing')}
        {' · '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap
        </a>
      </div>
    </div>
  )
}
