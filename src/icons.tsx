const paths = {
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15.7 15.7 21 21',
  pin: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0M14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  target:
    'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M12 2v4 M12 18v4 M2 12h4 M18 12h4 M13.6 12a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 1 1 3.2 0',
  gear: 'M9.5 3.3 10 1.8h4l.5 1.5.5 1.5 1.6.9 3-.6 2 3.5-2 2.2v2.4l2 2.2-2 3.5-3-.6-1.6.9-1 3h-4l-1-3-1.6-.9-3 .6-2-3.5 2-2.2v-2.4l-2-2.2 2-3.5 3 .6L9 4.8z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  sun: 'M12 7a5 5 0 1 1 0 10 5 5 0 1 1 0-10 M12 1.7v1.9 M12 20.4v1.9 M1.7 12h1.9 M20.4 12h1.9 M4.7 4.7l1.4 1.4 M17.9 17.9l1.4 1.4 M4.7 19.3l1.4-1.4 M17.9 6.1l1.4-1.4',
  moon: 'M20.7 14.1A9 9 0 0 1 9.9 3.3a8.98 8.98 0 1 0 10.8 10.8Z',
  pause: 'M8 5v14 M16 5v14',
  play: 'M6 4l13 8-13 8z',
  tune: 'M3 8h4 M11 8h10 M3 16h10 M17 16h4 M11 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 16a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  reset: 'M3 5v5h5 M3.8 9a8.5 8.5 0 1 1 .4 7',
  back: 'M6 6l12 12M6 18 18 6',
  plus: 'M12 4v16M4 12h16',
  swap: 'M7 4v16m-4-4 4 4 4-4 M17 20V4m-4 4 4-4 4 4',
  down: 'M7 10l5 5 5-5',
  download: 'M12 3v12M7 10l5 5 5-5M4 15v3q0 2 2 2h12q2 0 2-2v-3',
  share: 'M12 15V3M7.5 7.5 12 3l4.5 4.5M7 11H6q-2 0-2 2v6q0 2 2 2h12q2 0 2-2v-6q0-2-2-2h-1',
  map: 'M3 5.7 9 3l6 2.7L21 3v15.3L15 21l-6-2.7L3 21z M9 3v15.3M15 5.7V21',
  arrow: 'M6 18 18 6M6 6h12v12',
  navigate: 'M20.8 3.2 3 10.6q-.6.3.1.6l7 2.1a1 1 0 0 1 .6.6l2.1 7q.3.7.6.1z',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5',
  expand: 'M4 9V5q0-1 1-1h4M15 4h4q1 0 1 1v4M20 15v4q0 1-1 1h-4M9 20H5q-1 0-1-1v-4',
  pen: 'M14.5 5.5l4 4 M4 20l4.7-1 11-11a2.8 2.8 0 0 0-4-4l-11 11z',
  tick: 'M4.5 12 10 17.5 20 6.5',
  contour:
    'M8.2 3.2c-4 1.9-6.5 8.4-5 12.8s8.7 6.2 13.1 4.5c4-1.6 6.2-6.7 3.3-9.8-3-3.1-1.9-6.7-7.2-7.9q-2-.4-4.2.4ZM9 8c-3 2-3 8.1 2 8.3 4 .3 6.5-2.2 4.3-4.8S12 6 9 8Z',
  geometry: 'M3 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 15l6-7h5M17 6h4v4h-4z',
  layers: 'm12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5',
  rhythm: 'M3 10v4M7.5 6.5v11M12 3v18M16.5 8v8M21 6v12',
  route:
    'M6 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0h8.5q3 0 3-3t-3-3H9q-3 0-3-3t3-3h9m5 0a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0',
  copy: 'M7 16H5q-2 0-2-2V5q0-2 2-2h9q2 0 2 2v2M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2z',
  overview:
    'M8 3H5a2 2 0 0 0-2 2v3 M16 3h3a2 2 0 0 1 2 2v3 M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3 M8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0',
  enlarge: 'M14 3h7v7 M21 3l-8 8 M10 21H3v-7 M3 21l8-8',
  calendar:
    'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2 M7 3v4 M17 3v4 M3 10h18 M7.5 14h1M11.5 14h1M15.5 14h1M7.5 17.5h1M11.5 17.5h1',
  folder:
    'M3 7V6a2 2 0 0 1 2-2h4l2.5 3H19a2 2 0 0 1 2 2v1 M3 7v11a2 2 0 0 0 2 2h13.5a2 2 0 0 0 2-1.65L22 10H6.5L5 18',
  film: 'M13 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8 M9 9l4 3-4 3z M19 7v13m-3.5-3.5L19 20l3.5-3.5',
  photoSave:
    'M21 11V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8 M3 17l5-5 4.5 4.5 M14 9a1.4 1.4 0 1 1 2.8 0 1.4 1.4 0 1 1-2.8 0 M18.5 13v8 M15 17.5l3.5 3.5 3.5-3.5',
  image:
    'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM3 17l6-6 5 5 3-3 4 4M15 9a1 1 0 1 1 2 0 1 1 0 0 1-2 0',
  eye: 'M2 12Q12-3 22 12 12 27 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  walk: 'M13 4a1.5 1.5 0 1 1 3 0 1.5 1.5 0 1 1-3 0ZM6 12l2-4 4-1 3 4 3 1M12 7l-2 7 4 2.5 1.5 5.5M5 21l3-3 2-4',
}
export function Icon({ name, size = 21 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
export function Brand() {
  return (
    <span className="brand" lang="en">
      <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path
          d="M6 31V15a9 9 0 019-9h9a7.5 7.5 0 010 15H15l13 12"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="6" cy="31.5" r="5.5" fill="currentColor" />
        <circle cx="6" cy="31.5" r="2" fill="#eaf1ff" />
        <circle cx="28" cy="33" r="5.5" fill="currentColor" />
      </svg>
      Routeprint
    </span>
  )
}
