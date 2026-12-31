// Include notices in both standalone builds, even when distributed offline.
import project from '../LICENSE?raw'
import manrope from '@fontsource-variable/manrope/LICENSE?raw'
import plex from '@fontsource/ibm-plex-mono/LICENSE?raw'
import react from '../node_modules/react/LICENSE?raw'
import dom from '../node_modules/react-dom/LICENSE?raw'
import scheduler from '../node_modules/scheduler/LICENSE?raw'
import vite from '../node_modules/vite/LICENSE.md?raw'
import rolldown from '../node_modules/rolldown/LICENSE?raw'

const notices = new Map<string, string[]>()
for (const [name, notice] of [
  ['Routeprint (original code)', project],
  ['Manrope', manrope],
  ['IBM Plex Mono', plex],
  ['React', react],
  ['React DOM', dom],
  ['Scheduler', scheduler],
  ['Vite runtime helpers', vite.split('# Licenses of bundled dependencies')[0]],
  ['Rolldown runtime helpers', rolldown],
]) {
  const text = notice.trim()
  notices.set(text, [...(notices.get(text) ?? []), name])
}
export const licenses = Array.from(notices, ([text, names]) => names.join(' · ') + '\n\n' + text).join(
  '\n\n',
)
