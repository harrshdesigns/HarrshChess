// The miniplayer: the same game in a small separate window. It is a full copy of the app, so it works
// over plain HTTP; the main window steps aside while it is open (a seat or a clock only runs in one place).
import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { createStore, readLocal, writeLocal } from './store';

export interface MiniWindow {
  /** The page shown in the popup, for example "room/ABC234" or "local". */
  route: string;
  window: Window;
}

export const miniWindow = createStore<MiniWindow | null>(null);

/** The route whose popup was just closed, so the main window can pick the game up again. */
let returned = '';
export const takeReturned = (route: string) => {
  const match = returned === route;
  if (match) returned = '';
  return match;
};

let watcher: ReturnType<typeof setInterval> | undefined;

export function openMini(route: string): boolean {
  const popup = window.open(`${location.origin}/#/mini/${route}`, 'lanchess-mini', 'popup,width=440,height=440');
  if (!popup) return false;
  popup.focus();
  miniWindow.set({ route, window: popup });
  clearInterval(watcher);
  watcher = setInterval(() => {
    if (!popup.closed) return;
    clearInterval(watcher);
    returned = route;
    miniWindow.set(null);
  }, 400);
  return true;
}

export const inMiniWindow = () => location.hash.startsWith('#/mini/');

const stateKey = (route: string) => `lanchess:mini:${route}`;

/** What the other window left on this page: read by a new popup, and by the main window once it closes. */
export function useResumed<T>(route: string): T | null {
  return useState(() => (inMiniWindow() || takeReturned(route) ? readLocal<T | null>(stateKey(route), null) : null))[0];
}

/** The popup keeps the state saved as it changes; the main window saves it with the returned function before leaving. */
export function useHandover<T>(route: string, snapshot: () => T) {
  const save = () => writeLocal(stateKey(route), snapshot());
  useEffect(() => {
    if (inMiniWindow()) save();
  });
  return save;
}

export const forgetHandover = (route: string) => localStorage.removeItem(stateKey(route));

export function MiniButton({ route, before }: { route: string; before?: () => void }) {
  // The miniplayer shows the board alone; closing it brings the game back.
  if (inMiniWindow()) return null;
  return (
    <button
      title="Play in a small separate window"
      onClick={() => {
        before?.();
        if (!openMini(route)) alert('The browser blocked the popup. Allow popups for this page and try again.');
      }}
    >
      <Icon name="popout" />Miniplayer
    </button>
  );
}

export function MiniPlaceholder() {
  const mini = miniWindow.use();
  if (!mini) return null;
  return (
    <div className="page narrow">
      <div className="card empty">
        <h2>Playing in the miniplayer</h2>
        <p className="muted">The game is open in a separate small window. Close it, or bring the game back here.</p>
        <div className="row">
          <button onClick={() => mini.window.focus()}>Show miniplayer</button>
          <button className="primary" onClick={() => mini.window.close()}>Bring the game back</button>
        </div>
      </div>
    </div>
  );
}
