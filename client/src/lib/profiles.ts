// Profiles on this device: a name with a title, a picture and a starting rating.
// The one being played as is simply the name in the settings.
import { cleanName, type Title } from '../../../shared/protocol';
import { setSetting } from './settings';
import { createStore, readLocal, writeLocal } from './store';

export const FACES = ['♔', '♕', '♖', '♗', '♘', '♙', '🦊', '🐼', '🦁', '🐺', '🦅', '🐉'] as const;
export const COLOURS = ['#5f9433', '#3d6fb4', '#a04a9a', '#b4543d', '#a8842c', '#4b4845'] as const;
export const LEVELS = [
  { rating: 400, label: 'New to chess' },
  { rating: 800, label: 'Beginner' },
  { rating: 1200, label: 'Intermediate' },
  { rating: 1600, label: 'Advanced' },
] as const;

export interface Card {
  title?: Title;
  face?: string;
  colour?: string;
  /** Where this profile's rating against bots starts. */
  start?: number;
}

const KEY = 'lanchess:cards';
export const cards = createStore<Record<string, Card>>(readLocal(KEY, {}), value => writeLocal(KEY, value));

// Another window (a second tab, the miniplayer) may change them.
globalThis.window?.addEventListener('storage', e => {
  if (e.key === KEY) cards.set(() => readLocal(KEY, {}));
});

export const cardOf = (name: string): Card => cards.get()[cleanName(name)] ?? {};

export function saveCard(name: string, card: Card): void {
  cards.set(all => ({ ...all, [cleanName(name)]: { ...all[cleanName(name)], ...card } }));
}

export function removeCard(name: string): void {
  cards.set(all => Object.fromEntries(Object.entries(all).filter(([n]) => n !== name)));
}

export function playAs(name: string): void {
  setSetting('name', cleanName(name));
}
