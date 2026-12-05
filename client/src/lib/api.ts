import { useEffect } from 'react';
import { computeProfiles, type GameSource, type GameSummary, type ProfileStats, type StoredGame } from '../../../shared/records';
import type { OpenRoom } from '../../../shared/protocol';
import { filterGames } from '../../../shared/summary';
import { deleteDeviceGame, deviceGames, saveDeviceGames } from './deviceGames';
import { addPlayers, playerList, removePlayer } from './players';
import { STANDALONE } from './standalone';
import { createStore } from './store';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
  return body as T;
}

const post = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const serverApi = {
  games: (query = '') => request<GameSummary[]>(`/api/games${query}`),
  game: (id: string) => request<StoredGame>(`/api/games/${id}`),
  saveGames: (pgn: string, source: GameSource, rated = false) => post<{ ids: string[] }>('/api/games', { pgn, source, rated }),
  /** A game finished or saved here goes into this device's history and the host's. */
  keepGame: async (pgn: string, source: GameSource, rated = false) => {
    saveDeviceGames(pgn, source, rated);
    await api.saveGames(pgn, source, rated);
  },
  deleteGame: (id: string) => request(`/api/games/${id}`, { method: 'DELETE' }),
  openRooms: (tokens: Record<string, string>) => post<OpenRoom[]>('/api/rooms', { tokens }),
  discardRoom: (code: string) => request(`/api/rooms/${code}`, { method: 'DELETE' }),
  profiles: () => request<ProfileStats[]>('/api/profiles'),
  addProfile: (name: string) => post('/api/profiles', { name }),
  deleteProfile: (name: string) => request(`/api/profiles/${encodeURIComponent(name)}`, { method: 'DELETE' }),
};

/** The website build: history and players live in this browser. */
const deviceApi: typeof serverApi = {
  games: async (query = '') =>
    filterGames(deviceGames(), Object.fromEntries(new URLSearchParams(query))).map(({ pgn: _pgn, ...summary }) => summary),
  game: async id => {
    const found = deviceGames().find(g => g.id === id);
    if (!found) throw new Error('No such game');
    return found;
  },
  saveGames: async (pgn, source, rated) => ({ ids: Array.from({ length: saveDeviceGames(pgn, source, rated) }, () => '') }),
  keepGame: async (pgn, source, rated) => void saveDeviceGames(pgn, source, rated),
  deleteGame: async id => deleteDeviceGame(id),
  openRooms: async () => [],
  discardRoom: async () => ({}),
  profiles: async () => computeProfiles(playerList(), deviceGames()).sort((a, b) => b.elo - a.elo),
  addProfile: async name => {
    if (!addPlayers([name])) throw new Error('That name is empty or already used');
    return {};
  },
  deleteProfile: async name => removePlayer(name),
};

export const api = STANDALONE ? deviceApi : serverApi;

export interface ServerInfo {
  urls: { name: string; url: string }[];
  isHost: boolean;
  engineLocked: boolean;
  strongEngine: boolean;
}

export const serverInfo = createStore<ServerInfo | null>(null);
/** Set by the room page while this tab is in a live game. */
export const liveRoom = createStore(false);

export async function refreshInfo() {
  if (STANDALONE) return;
  try {
    serverInfo.set(await request<ServerInfo>('/api/info'));
  } catch {
    // Server unreachable; keep what we knew.
  }
}

export function useInfoPolling() {
  useEffect(() => {
    if (STANDALONE) return;
    void refreshInfo();
    const timer = setInterval(() => void refreshInfo(), 3000);
    return () => clearInterval(timer);
  }, []);
}

/** Fair play: true when engine, hints and opening names must be off. */
export function useAssistLocked(): boolean {
  const info = serverInfo.use();
  const live = liveRoom.use();
  return live || !!info?.engineLocked;
}
