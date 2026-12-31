import { useEffect, useLayoutEffect, useState } from 'react'
import { readMotion, motionDefaults, type MotionKey } from './motionSettings'
import { DEFAULT_CUSTOM, normalizeHex } from './ink.ts'

function getPreference(key: string) {
  try {
    return localStorage.getItem('routeprint.' + key)
  } catch {
    return null
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem('routeprint.' + key, value)
  } catch {
    /* file: or storage disabled */
  }
}

export function useAppearance(siteDark?: boolean) {
  const [dark, setDarkState] = useState(() => {
    if (siteDark !== undefined) return siteDark
    const theme =
      import.meta.env.MODE === 'demo' ? new URLSearchParams(location.search).get('theme') : null
    if (theme === 'light' || theme === 'dark') return theme === 'dark'
    return getPreference('theme') !== 'light'
  })
  function setDark(next: boolean) {
    setDarkState(next)
    if (import.meta.env.MODE !== 'demo') remember('theme', next ? 'dark' : 'light')
  }
  const [custom, setCustom] = useState(
    () => normalizeHex(getPreference('color') ?? '') ?? DEFAULT_CUSTOM,
  )
  useLayoutEffect(() => {
    const theme = dark ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#171719' : '#eeeae3')
  }, [dark])
  useLayoutEffect(() => {
    remember('color', custom)
  }, [custom])
  return { dark, setDark, custom, setCustom }
}

const reducedMotion = '(prefers-reduced-motion: reduce)'
export function useStreetMotion() {
  const [values, setValues] = useState(() => readMotion(getPreference('motion')))
  const [reduce, setReduce] = useState(() => matchMedia(reducedMotion).matches)

  useEffect(() => {
    if (import.meta.env.MODE === 'demo') return
    const media = matchMedia(reducedMotion)
    const update = () => setReduce(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  function save(next: typeof values) {
    setValues(next)
    remember('motion', JSON.stringify(next))
  }
  return {
    values,
    playing: values.enabled && !reduce,
    reduced: reduce && values.enabled,
    toggle() {
      // A manual play can override Reduce Motion for this visit only.
      setReduce(false)
      save({ ...values, enabled: reduce || !values.enabled })
    },
    change(key: MotionKey, value: number) {
      save({ ...values, [key]: value })
    },
    reset() {
      save({ ...values, ...motionDefaults })
    },
  }
}
