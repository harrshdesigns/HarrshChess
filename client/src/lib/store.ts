import { useSyncExternalStore } from 'react';

/** A tiny observable value, usable from React and from plain code. */
export function createStore<T>(initial: T, onSet?: (value: T) => void) {
  let value = initial;
  const listeners = new Set<() => void>();
  const get = () => value;
  const set = (next: T | ((previous: T) => T)) => {
    value = typeof next === 'function' ? (next as (p: T) => T)(value) : next;
    onSet?.(value);
    listeners.forEach(l => l());
  };
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  };
  return { get, set, use: () => useSyncExternalStore(subscribe, get) };
}

export function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: settings simply do not persist.
  }
}
