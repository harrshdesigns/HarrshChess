import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { importPgn } from '../shared/pgn';
import { cleanName } from '../shared/protocol';
import { computeProfiles, type GameSource, type GameSummary, type ProfileStats, type StoredGame } from '../shared/records';
import { filterGames, summarise, type GameFilter } from '../shared/summary';
import type { RoomData } from './room';

const ID = /^[a-f0-9-]{36}$/;

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(`${path}.tmp`, JSON.stringify(value));
  renameSync(`${path}.tmp`, path);
}

/** Plain JSON files on the host: one per game, one per unfinished room, one list of profile names. */
export class Store {
  private games = new Map<string, StoredGame>();
  private names: string[] = [];

  constructor(private dir: string) {
    mkdirSync(join(dir, 'games'), { recursive: true });
    mkdirSync(join(dir, 'rooms'), { recursive: true });
    for (const file of readdirSync(join(dir, 'games'))) {
      if (!file.endsWith('.json')) continue;
      const game = readJson<StoredGame>(join(dir, 'games', file));
      if (game?.id) this.games.set(game.id, game);
    }
    this.names = readJson<string[]>(join(dir, 'profiles.json')) ?? [];
  }

  loadRooms(): RoomData[] {
    return readdirSync(join(this.dir, 'rooms'))
      .filter(f => f.endsWith('.json'))
      .map(f => readJson<RoomData>(join(this.dir, 'rooms', f)))
      .filter((r): r is RoomData => !!r?.code);
  }

  saveRoom(room: RoomData): void {
    writeJson(join(this.dir, 'rooms', `${room.code}.json`), room);
  }

  deleteRoom(code: string): void {
    rmSync(join(this.dir, 'rooms', `${code}.json`), { force: true });
  }

  addGame(game: Omit<StoredGame, 'id'>): string {
    const stored: StoredGame = { id: randomUUID(), ...game };
    this.games.set(stored.id, stored);
    writeJson(join(this.dir, 'games', `${stored.id}.json`), stored);
    if (stored.source === 'lan' || stored.source === 'local') {
      this.addProfile(stored.white);
      this.addProfile(stored.black);
    }
    return stored.id;
  }

  /** Imports PGN text (one or many games). Throws if it cannot be read. */
  addPgn(text: string, source: GameSource, rated: boolean): string[] {
    return importPgn(text).slice(0, 1000).map(g => this.addGame(summarise(g, source, rated)));
  }

  getGame(id: string): StoredGame | null {
    return ID.test(id) ? this.games.get(id) ?? null : null;
  }

  deleteGame(id: string): boolean {
    if (!this.getGame(id)) return false;
    this.games.delete(id);
    rmSync(join(this.dir, 'games', `${id}.json`), { force: true });
    return true;
  }

  listGames(filter?: GameFilter): StoredGame[] {
    return filterGames(this.games.values(), filter);
  }

  summaries(filter?: GameFilter): GameSummary[] {
    return this.listGames(filter).map(({ pgn: _pgn, ...summary }) => summary);
  }

  profiles(): ProfileStats[] {
    return computeProfiles(this.names, this.summaries()).sort((a, b) => b.elo - a.elo);
  }

  addProfile(raw: string): boolean {
    const name = cleanName(raw);
    if (!name || name === '?' || this.names.includes(name) || this.names.length >= 200) return false;
    this.names.push(name);
    writeJson(join(this.dir, 'profiles.json'), this.names);
    return true;
  }

  deleteProfile(name: string): boolean {
    const index = this.names.indexOf(name);
    if (index < 0) return false;
    this.names.splice(index, 1);
    writeJson(join(this.dir, 'profiles.json'), this.names);
    return true;
  }
}
