export const motionDefaults = { intensity: 68, speed: 1, links: 55 }
export type MotionValues = typeof motionDefaults
export type MotionKey = keyof MotionValues
export const motionRanges = {
  intensity: { min: 0, max: 100, step: 1 },
  speed: { min: 0.25, max: 2, step: 0.25 },
  links: { min: 0, max: 100, step: 1 },
}

export function readMotion(raw: string | null) {
  const settings = { ...motionDefaults, enabled: true }
  if (!raw) return settings
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return settings
    if (typeof parsed.enabled === 'boolean') settings.enabled = parsed.enabled
    for (const key of Object.keys(motionRanges) as MotionKey[]) {
      const value = parsed[key]
      const { min, max, step } = motionRanges[key]
      if (
        Number.isFinite(value) &&
        value >= min &&
        value <= max &&
        Number.isInteger((value - min) / step)
      )
        settings[key] = value
    }
  } catch {
    // Ignore malformed or partial local storage without affecting the poster.
  }
  return settings
}
