import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp, type App } from '../server/app';
import { Manager } from '../server/manager';
import type { Connection } from '../server/room';
import { Store } from '../server/store';
import { timed } from '../shared/clock';
import { CODE_ALPHABET, parseClientMessage, type ClientMessage, type RoomOptions, type RoomState, type ServerMessage } from '../shared/protocol';

let dir: string;
let time = 1_000_000;
const now = () => time;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'lanchess-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const options: RoomOptions = { color: 'white', timeControl: timed(1, 0), variant: 'standard', rated: true, graceSec: 30 };

function client(m: Manager, ip = '192.168.1.20') {
  const inbox: ServerMessage[] = [];
  const conn: Connection = { id: Math.random().toString(), ip, token: '', name: '', ping: null, chatTimes: [], send: x => void inbox.push(structuredClone(x)) };
  const send = (msg: ClientMessage) => m.handle(conn, msg);
  const last = <T extends ServerMessage['t']>(t: T) => inbox.filter(x => x.t === t).at(-1) as Extract<ServerMessage, { t: T }> | undefined;
  const state = (): RoomState => last('state')!.state;
  return { conn, inbox, send, last, state };
}

function pair(opts: Partial<RoomOptions> = {}) {
  const store = new Store(dir);
  const m = new Manager(store, ip => ip === 'host', now);
  const a = client(m, 'host');
  a.send({ t: 'create', name: 'Ann', options: { ...options, ...opts } });
  const code = a.last('joined')!.code;
  const b = client(m);
  b.send({ t: 'join', code, name: 'Bob' });
  const mv = (who: typeof a, uci: string) => who.send({ t: 'move', uci, ply: who.state().moves.length });
  return { store, m, a, b, code, mv };
}

describe('rooms', () => {
  it('uses unambiguous 6 character codes and seats both players', () => {
    const { a, b, code } = pair();
    expect(code).toHaveLength(6);
    expect([...code].every(c => CODE_ALPHABET.includes(c))).toBe(true);
    expect(code).not.toMatch(/[01OIL]/);
    expect(a.last('joined')!.role).toBe('white');
    expect(b.last('joined')!.role).toBe('black');
    expect(b.state().status).toBe('playing');
  });
  it('only the host machine creates rooms', () => {
    const m = new Manager(new Store(dir), ip => ip === 'host', now);
    const x = client(m);
    x.send({ t: 'create', name: 'x', options });
    expect(x.last('error')!.code).toBe('not-host');
  });
  it('third visitor spectates and cannot move', () => {
    const { m, code } = pair();
    const s = client(m, '192.168.1.30');
    s.send({ t: 'join', code, name: 'Sue' });
    expect(s.last('joined')!.role).toBe('spectator');
    s.send({ t: 'move', uci: 'e2e4', ply: 0 });
    expect(s.state().moves).toHaveLength(0);
  });
  it('validates turn, ply and legality', () => {
    const { a, b, mv } = pair();
    mv(b, 'e7e5');
    mv(a, 'e2e5');
    a.send({ t: 'move', uci: 'e2e4', ply: 3 });
    expect(a.state().moves).toHaveLength(0);
    mv(a, 'e2e4');
    expect(b.state().moves.map(x => x.san)).toEqual(['e4']);
  });
  it('rate limits wrong codes', () => {
    const { m, code } = pair();
    const x = client(m, '10.0.0.9');
    for (let i = 0; i < 5; i++) x.send({ t: 'join', code: 'ZZZZZZ', name: 'x' });
    x.send({ t: 'join', code, name: 'x' });
    expect(x.last('error')!.code).toBe('rate-limited');
    time += 61_000;
    x.send({ t: 'join', code, name: 'x' });
    expect(x.last('joined')).toBeDefined();
  });
  it('a token restores the seat and replaces the old connection', () => {
    const { m, b, code, mv, a } = pair();
    mv(a, 'e2e4');
    const token = b.last('joined')!.token;
    const again = client(m);
    again.send({ t: 'join', code, name: 'Someone else', token });
    expect(again.last('joined')!.role).toBe('black');
    expect(again.state().players.black!.name).toBe('Bob');
    expect(b.last('replaced')).toBeDefined();
  });
  it('holds the clock for the disconnect grace period, once', () => {
    const { m, a, b, code, mv } = pair();
    mv(a, 'e2e4');
    mv(b, 'e7e5'); // clocks now run for white
    time += 5000;
    const token = a.last('joined')!.token;
    m.disconnect(a.conn);
    time += 20_000;
    m.tick();
    expect(b.state().clock!.hold).toBeGreaterThan(0);
    const back = client(m, 'host');
    back.send({ t: 'join', code, name: 'Ann', token });
    expect(back.state().clock!.white).toBe(55_000);
    m.disconnect(back.conn);
    time += 25_000; // 10s of grace left, so 15s are charged
    const third = client(m, 'host');
    third.send({ t: 'join', code, name: 'Ann', token });
    expect(third.state().clock!.white).toBe(40_000);
  });
  it('restores unfinished games after a server restart without charging downtime', () => {
    const { m, a, b, code, mv } = pair();
    mv(a, 'e2e4');
    mv(b, 'e7e5');
    time += 4000;
    m.rooms.get(code)!.dirty = true;
    m.persist();
    const tokenA = a.last('joined')!.token;
    time += 3_600_000;
    const m2 = new Manager(new Store(dir), ip => ip === 'host', now);
    m2.tick();
    const back = client(m2, 'host');
    back.send({ t: 'join', code, name: 'Ann', token: tokenA });
    expect(back.state().status).toBe('playing');
    expect(back.state().moves.map(x => x.san)).toEqual(['e4', 'e5']);
    expect(back.state().clock!.white).toBe(56_000);
  });
  it('pauses a game both players left, until both are back', () => {
    const { m, a, b, code, mv } = pair();
    mv(a, 'e2e4');
    mv(b, 'e7e5');
    const [tokenA, tokenB] = [a.last('joined')!.token, b.last('joined')!.token];
    m.disconnect(b.conn);
    m.disconnect(a.conn);
    time += 3_600_000;
    m.tick();
    const ann = client(m, 'host');
    ann.send({ t: 'join', code, name: 'Ann', token: tokenA });
    time += 120_000;
    m.tick();
    expect(ann.state()).toMatchObject({ status: 'playing', adjourned: true });
    const bob = client(m);
    bob.send({ t: 'join', code, name: 'Bob', token: tokenB });
    expect(bob.state().adjourned).toBe(false);
    expect(bob.state().clock!.white).toBe(60_000);
    time += 1000;
    m.tick();
    mv(ann, 'g1f3');
    expect(bob.state().clock!.white).toBe(59_000);
  });
  it('lists unfinished games and gives a seat back by name', () => {
    const { m, a, b, code, mv } = pair();
    mv(a, 'e2e4');
    const token = b.last('joined')!.token;
    expect(m.openRooms('192.168.1.20', { [code]: token })[0]).toMatchObject({ code, you: 'black', plies: 1 });
    expect(m.openRooms('192.168.1.99', {})).toEqual([]);
    expect(m.openRooms('host', {})).toHaveLength(1);
    expect(m.discard(code)).toBe(false);
    // A connected player cannot be pushed out by someone using the same name.
    const copy = client(m, '192.168.1.50');
    copy.send({ t: 'join', code, name: 'Bob' });
    expect(copy.last('joined')!.role).toBe('spectator');
    m.disconnect(copy.conn);
    m.disconnect(b.conn);
    const fresh = client(m);
    fresh.send({ t: 'join', code, name: 'bob' });
    expect(fresh.last('joined')!.role).toBe('black');
    m.disconnect(fresh.conn);
    m.disconnect(a.conn);
    expect(m.discard(code)).toBe(true);
    expect(new Store(dir).loadRooms()).toEqual([]);
  });
  it('flag fall ends the game and saves it', () => {
    const { m, a, b, store, mv } = pair();
    mv(a, 'e2e4');
    mv(b, 'e7e5');
    time += 61_000;
    m.tick();
    expect(a.state().result).toEqual({ winner: 'black', reason: 'timeout' });
    expect(store.summaries()).toHaveLength(1);
    expect(store.getGame(a.state().savedGameId!)!.pgn).toContain('%clk');
    expect(store.profiles().find(p => p.name === 'Bob')!.elo).toBeGreaterThan(1500);
  });
  it('draw offer, takeback, rematch with swapped colours and score', () => {
    const { a, b, mv } = pair();
    mv(a, 'e2e4');
    a.send({ t: 'action', action: 'offerDraw' });
    mv(b, 'e7e5');
    expect(a.state().offers.draw).toBeNull();
    b.send({ t: 'action', action: 'requestTakeback' });
    a.send({ t: 'action', action: 'acceptTakeback' });
    expect(a.state().moves.map(x => x.san)).toEqual(['e4']);
    b.send({ t: 'action', action: 'resign' });
    expect(a.state().result).toEqual({ winner: 'white', reason: 'resign' });
    a.send({ t: 'action', action: 'rematch' });
    b.send({ t: 'action', action: 'rematch' });
    expect(b.last('state')!.role).toBe('white');
    expect(b.state().players.black).toEqual({ name: 'Ann', score: 1 });
    expect(b.state().moves).toHaveLength(0);
    expect(b.state().status).toBe('playing');
  });
  it('abort only before move 2; draw by agreement; claims', () => {
    const { a, b, mv } = pair();
    mv(a, 'g1f3');
    mv(b, 'g8f6');
    a.send({ t: 'action', action: 'abort' });
    expect(a.state().status).toBe('playing');
    for (const [x, y] of [['f3g1', 'f6g8'], ['g1f3', 'g8f6'], ['f3g1', 'f6g8']] as const) {
      mv(a, x);
      mv(b, y);
    }
    expect(a.state().claim).toBe('threefold');
    a.send({ t: 'action', action: 'claimDraw' });
    expect(a.state().result).toEqual({ winner: null, reason: 'threefold' });
  });
  it('fair play lock covers players and spectators of a live game', () => {
    const { m, a } = pair();
    expect(m.isInLiveGame('192.168.1.20')).toBe(true);
    expect(m.isInLiveGame('host')).toBe(true);
    expect(m.isInLiveGame('192.168.1.99')).toBe(false);
    expect(a.state().fairPlay).toBe(true);
    a.send({ t: 'action', action: 'resign' });
    expect(m.isInLiveGame('192.168.1.20')).toBe(false);
  });
});

describe('protocol', () => {
  it('rejects junk', () => {
    for (const bad of ['', 'x', '[]', '{"t":"move"}', '{"t":"create","name":"a","options":{}}', '{"t":"action","action":"win"}', '{"t":"chat","text":""}']) {
      expect(parseClientMessage(bad)).toBeNull();
    }
    expect(parseClientMessage('{"t":"join","code":"abc-def","name":" a "}')).toMatchObject({ code: 'ABCDEF', name: 'a' });
  });
});

describe('server over a real socket', () => {
  let app: App;
  afterEach(() => app.close());
  it('creates, joins and relays a move', async () => {
    app = createApp({ dataDir: dir, clientDir: dir, engineFullDir: dir });
    const port = await app.listen(0, '127.0.0.1');
    const open = async () => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const inbox: ServerMessage[] = [];
      const waiters: (() => void)[] = [];
      ws.on('message', d => {
        inbox.push(JSON.parse(d.toString()));
        waiters.splice(0).forEach(f => f());
      });
      await new Promise(r => ws.once('open', r));
      const until = async (test: (m: ServerMessage) => boolean) => {
        for (;;) {
          const hit = inbox.find(test);
          if (hit) return hit;
          await new Promise<void>(r => waiters.push(r));
        }
      };
      return { send: (m: ClientMessage) => ws.send(JSON.stringify(m)), until };
    };
    const a = await open();
    a.send({ t: 'create', name: 'A', options });
    const joined = (await a.until(m => m.t === 'joined')) as Extract<ServerMessage, { t: 'joined' }>;
    const b = await open();
    b.send({ t: 'join', code: joined.code, name: 'B' });
    await b.until(m => m.t === 'joined');
    a.send({ t: 'move', uci: 'e2e4', ply: 0 });
    await b.until(m => m.t === 'state' && m.state.moves.length === 1);
    const info = await (await fetch(`http://127.0.0.1:${port}/api/info`)).json();
    expect(info.engineLocked).toBe(true);
    expect((await fetch(`http://127.0.0.1:${port}/engine/stockfish.js`)).status).toBe(403);
    expect((await fetch(`http://127.0.0.1:${port}/api/games/x`, { method: 'DELETE', headers: { origin: 'http://evil.example' } })).status).toBe(403);
  });
});
