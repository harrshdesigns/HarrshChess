import { resultTag } from '../shared/game';
import { gameToPgn } from '../shared/pgn';
import { CODE_ALPHABET, CODE_LENGTH, type ClientMessage, type ErrorCode, type OpenRoom } from '../shared/protocol';
import { VARIANTS } from '../shared/variants';
import { checkOptions, newToken, Room, type Connection, type FinishedGame, type RoomData } from './room';
import type { StoredGame } from '../shared/records';

const MAX_ROOMS = 100;
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 60_000;
const IDLE_ROOM_MS = 24 * 3600_000;
/** Unfinished games wait this long to be resumed. */
const UNFINISHED_ROOM_MS = 30 * IDLE_ROOM_MS;
const RUNNING_SAVE_MS = 3000;

/** What the manager needs saved: files on the LAN host, browser storage for online games. */
export interface RoomStore {
  loadRooms(): RoomData[];
  saveRoom(room: RoomData): void;
  deleteRoom(code: string): void;
  addGame(game: Omit<StoredGame, 'id'>): string;
}

const randomInt = (below: number) => crypto.getRandomValues(new Uint32Array(1))[0]! % below;

export class Manager {
  rooms = new Map<string, Room>();
  private roomOf = new Map<Connection, Room>();
  private failures = new Map<string, number[]>();

  constructor(
    private store: RoomStore,
    private isHostAddress: (ip: string) => boolean,
    private now: () => number = Date.now,
  ) {
    for (const data of store.loadRooms()) {
      try {
        this.rooms.set(data.code, Room.restore(data, now, this.saveFinished));
      } catch (e) {
        console.warn(`Skipping unreadable room ${data.code}: ${(e as Error).message}`);
      }
    }
  }

  private saveFinished = ({ room, game }: FinishedGame): string | null => {
    const result = room.result!;
    const white = room.players.white!.name;
    const black = room.players.black!.name;
    const pgn = gameToPgn(room.options.variant, room.initialFen, game.moves, {
      white, black, result, timeControl: room.options.timeControl,
      event: `${room.options.rated ? 'Rated' : 'Casual'} ${VARIANTS[room.options.variant].name} game`,
    });
    return this.store.addGame({
      date: this.now(), white, black, result: resultTag(result), reason: result.reason,
      variant: room.options.variant, source: 'lan', rated: room.options.rated,
      plies: game.moves.length, pgn,
    });
  };

  private newCode(): string {
    for (;;) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
      if (!this.rooms.has(code)) return code;
    }
  }

  private isRateLimited(ip: string): boolean {
    const recent = (this.failures.get(ip) ?? []).filter(t => this.now() - t < FAIL_WINDOW_MS);
    this.failures.set(ip, recent);
    return recent.length >= MAX_FAILS;
  }

  handle(conn: Connection, message: ClientMessage): void {
    const fail = (code: ErrorCode, text: string) => conn.send({ t: 'error', code, message: text });
    if (message.t === 'create') {
      if (!this.isHostAddress(conn.ip)) return fail('not-host', 'Rooms are created on the host PC');
      const problem = checkOptions(message.options);
      if (problem) return fail('bad-options', problem);
      if (this.rooms.size >= MAX_ROOMS) this.prune(0);
      if (this.rooms.size >= MAX_ROOMS) return fail('not-allowed', 'Too many open rooms');
      this.disconnect(conn);
      const room = Room.create(this.newCode(), message.options, this.now, this.saveFinished);
      this.rooms.set(room.data.code, room);
      const color = message.options.color === 'random' ? (randomInt(2) ? 'white' : 'black') : message.options.color;
      conn.name = message.name;
      conn.title = message.title;
      this.enter(conn, room, newToken(), false, color);
      return;
    }
    if (message.t === 'join') {
      if (this.isRateLimited(conn.ip)) return fail('rate-limited', 'Too many wrong codes. Wait a minute and try again');
      const room = this.rooms.get(message.code);
      if (!room) {
        this.failures.get(conn.ip)!.push(this.now());
        return fail('no-room', 'No room with that code');
      }
      this.disconnect(conn);
      conn.name = message.name;
      conn.title = message.title;
      this.enter(conn, room, message.token, message.spectate === true);
      return;
    }
    const room = this.roomOf.get(conn);
    if (!room) return fail('not-allowed', 'You are not in a room');
    switch (message.t) {
      case 'move':
        if (!room.move(conn, message.uci, message.ply)) {
          fail('illegal-move', 'Move rejected');
          conn.send({ t: 'state', state: room.state(), role: room.roleOf(conn) });
        }
        break;
      case 'action':
        if (!room.action(conn, message.action)) fail('not-allowed', 'That is not possible right now');
        break;
      case 'chat':
        if (!room.chat(conn, message.text)) fail('not-allowed', 'Slow down');
        break;
      case 'leave':
        this.disconnect(conn);
        break;
    }
    this.persist();
  }

  private enter(conn: Connection, room: Room, token: string | undefined, spectate: boolean, preferred?: 'white' | 'black'): void {
    this.roomOf.set(conn, room);
    // `joined` goes first so the client stores its token before the first state arrives.
    const original = conn.send.bind(conn);
    const queued: Parameters<Connection['send']>[0][] = [];
    conn.send = m => void queued.push(m);
    const role = room.join(conn, token, spectate, preferred);
    conn.send = original;
    conn.send({ t: 'joined', code: room.data.code, token: conn.token, role });
    for (const m of queued) conn.send(m);
    this.persist();
  }

  disconnect(conn: Connection): void {
    const room = this.roomOf.get(conn);
    if (!room) return;
    this.roomOf.delete(conn);
    room.leave(conn);
    this.persist();
  }

  /** Called several times a second: flag falls and periodic saving of running clocks. */
  tick(): void {
    for (const room of this.rooms.values()) {
      room.tick();
      if (room.data.status === 'playing' && room.data.clock?.running && room.data.clock.since !== null && this.now() - room.data.savedAt > RUNNING_SAVE_MS) {
        room.dirty = true;
      }
    }
    this.persist();
  }

  heartbeat(): void {
    for (const room of this.rooms.values()) {
      const presence = room.presence();
      for (const conn of room.connections) conn.send({ t: 'presence', presence });
    }
  }

  prune(idle = IDLE_ROOM_MS): void {
    for (const [code, room] of this.rooms) {
      if (room.connections.size) continue;
      const age = this.now() - room.data.touchedAt;
      const unfinished = room.data.status === 'playing' && room.data.moves.length > 0;
      if (unfinished ? age >= UNFINISHED_ROOM_MS : age >= (room.data.status === 'playing' ? IDLE_ROOM_MS : idle)) {
        this.rooms.delete(code);
        this.store.deleteRoom(code);
      }
    }
  }

  /** Unfinished games a device may resume: those it holds a seat token for, or all of them on the host. */
  openRooms(ip: string, tokens: Record<string, unknown>): OpenRoom[] {
    const host = this.isHostAddress(ip);
    return [...this.rooms.values()]
      .filter(room => room.data.status !== 'over')
      .map(room => {
        const token = tokens[room.data.code];
        return room.summary(typeof token === 'string' ? token : undefined);
      })
      .filter(r => r.you || (host && (r.plies > 0 || r.status === 'waiting')))
      .sort((a, b) => b.touchedAt - a.touchedAt);
  }

  /** The host may throw away a game nobody is connected to. */
  discard(code: string): boolean {
    const room = this.rooms.get(code);
    if (!room || room.connections.size) return false;
    this.rooms.delete(code);
    this.store.deleteRoom(code);
    return true;
  }

  persist(): void {
    for (const room of this.rooms.values()) {
      if (!room.dirty) continue;
      room.dirty = false;
      this.store.saveRoom(room.serialize());
    }
  }

  /** Is anyone at this address playing or watching a live LAN game? Used for fair play. */
  isInLiveGame(ip: string): boolean {
    const key = this.isHostAddress(ip) ? 'host' : ip;
    const same = (other: string) => (this.isHostAddress(other) ? 'host' : other) === key;
    return [...this.rooms.values()].some(room => {
      if (room.data.status !== 'playing' || !room.connections.size) return false;
      return (
        [...room.connections].some(c => same(c.ip)) ||
        [room.data.players.white, room.data.players.black].some(seat => seat && same(seat.ip))
      );
    });
  }
}
