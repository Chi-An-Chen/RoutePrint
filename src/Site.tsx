import { Brand, Icon } from './icons'
import './site.css'

export const isPages = import.meta.env.MODE === 'pages' || import.meta.env.MODE === 'pages-timeline'
const query = isPages ? new URLSearchParams(location.search) : null
export const siteLanguage =
  query?.get('lang') === 'en' ? 'en' : query?.get('lang') === 'zh-TW' ? 'zh' : undefined
export const siteDark =
  query?.get('theme') === 'light' ? false : query?.get('theme') === 'dark' ? true : undefined

// Never copy arbitrary query strings, filenames, positions or dates between modes.
function appearance(en: boolean, dark: boolean) {
  return '?lang=' + (en ? 'en' : 'zh-TW') + '&theme=' + (dark ? 'dark' : 'light')
}
export function updateSiteAppearance(en: boolean, dark: boolean, prints = location.hash === '#prints') {
  if (isPages) history.replaceState(null, '', appearance(en, dark) + (prints ? '#prints' : ''))
}

type Props = { en: boolean; dark: boolean; timeline?: boolean; keepOpen?: boolean; busy?: boolean }

export function SiteBrand({ en, dark, timeline = false, keepOpen, busy }: Props) {
  if (!isPages) return <Brand />
  const poster = en ? 'Poster' : '散步海報'
  const destination = timeline ? poster : 'Timeline'
  const label = keepOpen ? destination + (en ? ' (opens in a new tab)' : '（另開分頁）') : destination
  const link = (
    <a
      data-id={timeline ? 'go-poster' : 'go-timeline'}
      href={busy ? undefined : (timeline ? '../' : './timeline/') + appearance(en, dark)}
      aria-disabled={busy || undefined}
      aria-label={label}
      title={label}
      target={keepOpen ? '_blank' : undefined}
      rel="noreferrer noopener"
    >
      <span>{destination}</span>
      <Icon name={keepOpen ? 'arrow' : 'down'} size={16} />
    </a>
  )
  return (
    <div className="site-brand">
      <Brand />
      <nav aria-label={en ? 'Routeprint modes' : '作品模式'}>
        {timeline && link}
        <span aria-current="page">{timeline ? 'Timeline' : poster}</span>
        {!timeline && link}
      </nav>
    </div>
  )
}
