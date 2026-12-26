// Challenging a friend without accounts or a server of our own. Each device has a friend code, and while the app
// is open it can be reached under that code through the same public PeerJS service online play uses.
import Peer, { type DataConnection } from 'peerjs';
import { makeCode, readChallenge, type Answer, type Challenge, type Friend } from '../../../shared/friends';
import { cleanName, type RoomOptions } from '../../../shared/protocol';
import { createOnlineRoom } from './online';
import { settings } from './settings';
import { createStore, readLocal, writeLocal } from './store';
import { navigate } from './ui';

const KEY = 'lanchess:friends';
const PREFIX = 'lanchess-friend-';
const ANSWER_MS = 45_000;

interface Saved {
  code: string;
  /** Off until asked for: being reachable means talking to the matchmaking service. */
  on: boolean;
  list: Friend[];
}

const loaded = (): Saved => ({ code: '', on: false, list: [], ...readLocal<Partial<Saved>>(KEY, {}) });
export const friends = createStore<Saved>(loaded(), value => writeLocal(KEY, value));

export const reachable = createStore<'off' | 'connecting' | 'ready' | 'elsewhere' | 'offline'>('off');
export const incoming = createStore<(Challenge & { answer: (answer: Answer) => void }) | null>(null);
export const outgoing = createStore<{ name: string; state: 'calling' | 'accepted' | 'declined' | 'busy' | 'unreachable'; cancel: () => void } | null>(null);

let peer: Peer | null = null;

export function addFriend(friend: Friend): void {
  friends.set(f => ({ ...f, list: [...f.list.filter(x => x.code !== friend.code), { code: friend.code, name: cleanName(friend.name) || 'Friend' }] }));
}

export const removeFriend = (code: string) => friends.set(f => ({ ...f, list: f.list.filter(x => x.code !== code) }));

export function setReachable(on: boolean): void {
  friends.set(f => ({ ...f, on, code: f.code || makeCode(bytes => crypto.getRandomValues(bytes)) }));
  if (on) listen();
  else {
    peer?.destroy();
    peer = null;
    reachable.set('off');
  }
}

/** Starts answering to this device's code. Safe to call again. */
export function listen(): void {
  const { on, code } = friends.get();
  if (!on || (peer && !peer.destroyed)) return;
  reachable.set('connecting');
  const mine = new Peer(PREFIX + code);
  peer = mine;
  mine.on('open', () => reachable.set('ready'));
  mine.on('connection', answerCall);
  mine.on('disconnected', () => setTimeout(() => !mine.destroyed && mine.reconnect(), 3000));
  mine.on('error', (error: { type?: string }) => {
    // A friend who is not there is that call's problem, not ours.
    if (error.type === 'peer-unavailable') {
      const call = outgoing.get();
      if (call?.state === 'calling') outgoing.set({ ...call, state: 'unreachable' });
      return;
    }
    reachable.set(error.type === 'unavailable-id' ? 'elsewhere' : 'offline');
    if (!mine.open) {
      mine.destroy();
      // Another window may close, or the network come back.
      setTimeout(listen, 15_000);
    }
  });
}

function answerCall(link: DataConnection) {
  link.on('data', data => {
    const challenge = readChallenge(data);
    if (!challenge) return void link.close();
    if (incoming.get()) return void link.send({ t: 'busy' });
    const answer = (reply: Answer) => {
      incoming.set(null);
      void link.send({ t: reply });
      if (reply !== 'accept') return;
      addFriend(challenge.from);
      navigate(`/online/${challenge.room}`);
    };
    incoming.set({ ...challenge, answer });
    // The caller gave up.
    link.on('close', () => incoming.get()?.room === challenge.room && incoming.set(null));
  });
}

/** Creates a room, goes to it and asks `friend` to join. */
export function challenge(friend: Friend, options: RoomOptions, clock: string): void {
  outgoing.get()?.cancel();
  setReachable(true);
  const name = settings.get().name || 'Player';
  const room = createOnlineRoom(name, options);
  navigate(`/online/${room}`);

  let link: DataConnection | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    clearTimeout(timer);
    link?.close();
    outgoing.set(null);
  };
  outgoing.set({ name: friend.name, state: 'calling', cancel });
  const finish = (state: 'accepted' | 'declined' | 'busy' | 'unreachable') => {
    clearTimeout(timer);
    if (outgoing.get()?.cancel === cancel) outgoing.set({ name: friend.name, state, cancel });
  };
  const call = () => {
    if (outgoing.get()?.cancel !== cancel) return;
    if (!peer?.open) return void (timer = setTimeout(call, 300));
    link = peer.connect(PREFIX + friend.code, { reliable: true, serialization: 'json' });
    link.on('open', () => void link!.send({ t: 'challenge', from: { code: friends.get().code, name }, room, clock }));
    link.on('data', data => {
      const reply = (data as { t?: string })?.t;
      if (reply === 'accept') finish('accepted');
      else if (reply === 'decline') finish('declined');
      else if (reply === 'busy') finish('busy');
    });
    timer = setTimeout(() => finish('unreachable'), ANSWER_MS);
  };
  call();
}

// A reload or a closed tab gives the code back at once.
globalThis.window?.addEventListener('pagehide', () => peer?.destroy());
