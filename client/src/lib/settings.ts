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

export interface Settings {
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
