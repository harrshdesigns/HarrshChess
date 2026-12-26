import { createStore, readLocal, writeLocal } from './store';

export const BOARD_THEMES = {
  brown: ['#f0d9b5', '#b58863'],
  blue: ['#dee3e6', '#8ca2ad'],
  green: ['#ebecd0', '#739552'],
  purple: ['#e6dcf0', '#8877b0'],
  slate: ['#cfd3d8', '#6b7480'],
  walnut: ['#d9b98c', '#7a4f32'],
} as const;

export const PIECE_SETS = ['cburnett', 'chessnut', 'rhosgfx', 'fantasy', 'celtic'] as const;

/** Quiet, deep backdrops behind the glass: one tone each, with a little light in two corners. */
export const WALLPAPERS = {
  graphite: 'radial-gradient(at 12% 0%, #4b4e57 0, transparent 55%), radial-gradient(at 92% 100%, #3b362e 0, transparent 55%), #141518',
  midnight: 'radial-gradient(at 12% 0%, #2b4068 0, transparent 55%), radial-gradient(at 92% 100%, #1b2744 0, transparent 55%), #0b101d',
  emerald: 'radial-gradient(at 12% 0%, #24503f 0, transparent 55%), radial-gradient(at 92% 100%, #12332a 0, transparent 55%), #08150f',
  bronze: 'radial-gradient(at 12% 0%, #5a4630 0, transparent 55%), radial-gradient(at 92% 100%, #33261b 0, transparent 55%), #15100c',
} as const;

export interface Settings {
  language: 'en' | 'hi';
  largeText: boolean;
  highContrast: boolean;
  speakMoves: boolean;
  checkUpdates: boolean;
  vibrate: boolean;
  keepAwake: boolean;
  glass: boolean;
  /** How see-through the glass is, in percent. */
  glassClear: number;
  glassBlur: number;
  wallpaper: keyof typeof WALLPAPERS;
  name: string;
  theme: 'dark' | 'light';
  board: keyof typeof BOARD_THEMES;
  pieces: (typeof PIECE_SETS)[number];
  sound: boolean;
  animation: number;
  coordinates: boolean;
  showDests: boolean;
  premove: boolean;
  autoQueen: boolean;
  confirmMove: boolean;
  keyboardInput: boolean;
  autoFlip: boolean;
  blindfold: boolean;
  zen: boolean;
  muteChat: boolean;
  engineLimit: 'depth' | 'time';
  engineDepth: number;
  engineSeconds: number;
  engineHash: number;
  multiPv: number;
  strongEngine: boolean;
  /** Version of the design; older saved settings move to the new default board once. */
  look: number;
}

const DEFAULTS: Settings = {
  language: 'en', largeText: false, highContrast: false, speakMoves: false, checkUpdates: true,
  vibrate: true, keepAwake: true,
  glass: true, glassClear: 45, glassBlur: 24, wallpaper: 'graphite',
  name: '', theme: globalThis.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark', board: 'green', pieces: 'cburnett', sound: true, animation: 200, coordinates: true,
  showDests: true, premove: true, autoQueen: false, confirmMove: false, keyboardInput: false, autoFlip: true,
  blindfold: false, zen: false, muteChat: false, engineLimit: 'depth', engineDepth: 16, engineSeconds: 2,
  engineHash: 32, multiPv: 3, strongEngine: false, look: 2,
};

function loaded(): Settings {
  const saved = readLocal<Partial<Settings>>('lanchess:settings', {});
  return { ...DEFAULTS, ...saved, ...(saved.look === 2 ? {} : { board: DEFAULTS.board, look: 2 }) };
}

export const settings = createStore<Settings>(
  loaded(),
  value => writeLocal('lanchess:settings', value),
);

// A change made in another window (the miniplayer, or a second tab) applies here too.
globalThis.window?.addEventListener('storage', e => {
  if (e.key === 'lanchess:settings') settings.set(s => ({ ...s, ...readLocal<Partial<Settings>>('lanchess:settings', {}) }));
});

export const useSettings = settings.use;
export const setSetting = <K extends keyof Settings>(key: K, value: Settings[K]) =>
  settings.set(s => ({ ...s, [key]: value }));

export const pieceUrl = (set: string, color: string, role: string) =>
  `/pieces/${set}/${color[0]}${role === 'knight' ? 'N' : role[0]!.toUpperCase()}.svg`;
