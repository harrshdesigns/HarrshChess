// Line icons drawn inline, so nothing has to be downloaded.
const PATHS = {
  home: 'M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5',
  users: 'M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M9.5 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 20v-1.5a4 4 0 0 0-3-3.9M15.5 3.6a3.5 3.5 0 0 1 0 6.8',
  cpu: 'M6 6h12v12H6zM9.5 9.5h5v5h-5zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4',
  book: 'M12 6.5C10.5 5 8 4.5 3 4.5v14c5 0 7.5.5 9 2 1.5-1.5 4-2 9-2v-14c-5 0-7.5.5-9 2zM12 6.5v14',
  search: 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15M21 21l-5.2-5.2',
  puzzle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 12h.01',
  edit: 'M14.5 4.5l5 5L9 20H4v-5zM12.5 6.5l5 5',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7.5V12l3.5 2',
  chart: 'M4 20V11M10 20V4M16 20v-6M22 20H2',
  award: 'M12 14.5a6 6 0 1 0 0-12 6 6 0 0 0 0 12M8.5 13.5L7 22l5-3 5 3-1.5-8.5',
  settings: 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h10M18 18h2M16 4v4M8 10v4M16 16v4',
  glass: 'M12 3s6.5 6.8 6.5 11.3a6.5 6.5 0 0 1-13 0C5.5 9.800 12 3 12 3zM9 14.500a3 3 0 0 0 3 3',
  share: 'M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
  download: 'M12 3v12M8 11l4 4 4-4M5 20h14',
  flip: 'M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4',
  maximize: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  volume: 'M4 9.5h3.5L13 5v14l-5.5-4.5H4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9.5h3.5L13 5v14l-5.5-4.5H4zM17 9.5l5 5M22 9.5l-5 5',
  zen: 'M4 6h16M4 12h16M4 18h10',
  eyeOff: 'M3 3l18 18M10.6 5.2A10.8 10.8 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.2 4M6.5 6.7C3.9 8.5 2.5 12 2.5 12s3.5 7 9.5 7a9.5 9.5 0 0 0 4-.9M9.9 10a3 3 0 0 0 4.1 4.1',
  first: 'M18 5l-8 7 8 7M6 5v14',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  last: 'M6 5l8 7-8 7M18 5v14',
  pause: 'M9 5v14M15 5v14',
  close: 'M6 6l12 12M18 6L6 18',
  flag: 'M5 21V4M5 4.5h13l-2.5 4.5 2.5 4.5H5',
  undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  bulb: 'M9 18h6M10 21.5h4M12 2.5a6.5 6.5 0 0 0-4 11.6c.7.6 1 1.3 1 2.1v.3h6v-.3c0-.8.3-1.5 1-2.1a6.5 6.5 0 0 0-4-11.6z',
  popout: 'M13 4h7v7M20 4l-8.5 8.5M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5',
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  eraser: 'M8 20h12M4.5 15.5l9-10 6 6-8 8.5H8z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8',
  moon: 'M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5v1a3.5 3.5 0 0 0 3.7 3.5M16 6h3.5v1a3.5 3.5 0 0 1-3.7 3.5M12 13v4M8.5 20.5h7M9.5 20.5c0-2.3 1-3.5 2.5-3.5s2.5 1.2 2.5 3.5',
} as const;

export type IconName = keyof typeof PATHS;

/** Decorative: the text or aria-label beside it names the control. */
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
