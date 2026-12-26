// Challenging a friend without accounts or a server of our own. Each device has a friend code, and while the app
// is open it can be reached under that code through the same relay online play uses.
import { makeCode, readChallenge, type Answer, type Challenge, type Friend } from '../../../shared/friends';
import { cleanName, type RoomOptions } from '../../../shared/protocol';
import { askToNotify, holdAwake, notify } from './notify';
import { createOnlineRoom, discardHosted } from './online';
import { claim, dial, listen as waitFor, type Link } from './relay';
import { settings } from './settings';
import { createStore, readLocal, writeLocal } from './store';
import { navigate } from './ui';

const KEY = 'lanchess:friends';
/** Long enough to tell a friend to open the app. */
const ANSWER_MS = 120_000;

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
export const outgoing = createStore<{ name: string; room: string; state: 'calling' | 'accepted' | 'declined' | 'busy' | 'unreachable'; cancel: () => void } | null>(null);

let waiting: { close: () => void } | null = null;

export function addFriend(friend: Friend): void {
  friends.set(f => ({ ...f, list: [...f.list.filter(x => x.code !== friend.code), { code: friend.code, name: cleanName(friend.name) || 'Friend' }] }));
}

export const removeFriend = (code: string) => friends.set(f => ({ ...f, list: f.list.filter(x => x.code !== code) }));

export function setReachable(on: boolean): void {
  friends.set(f => ({ ...f, on, code: f.code || makeCode(bytes => crypto.getRandomValues(bytes)) }));
  if (on) {
    askToNotify();
    listen();
  } else {
    waiting?.close();
    waiting = null;
    holdAwake('friends', false);
    reachable.set('off');
  }
}

/** Starts answering to this device's code. Safe to call again. */
export function listen(): void {
  const { on, code } = friends.get();
  if (!on || waiting) return;
  reachable.set('connecting');
  holdAwake('friends', true);
  let closed = false;
  let release = () => {};
  let line: { close: () => void } | null = null;
  const mine = {
    close() {
      closed = true;
      line?.close();
      release();
    },
  };
  waiting = mine;
  void claim('friends').then(lock => {
    if (closed) return lock?.();
    if (!lock) {
      // Another window has it; it may close later.
      reachable.set('elsewhere');
      waiting = null;
      return void setTimeout(listen, 5000);
    }
    release = lock;
    line = waitFor(code, {
      link: answerCall,
      status: up => reachable.set(up ? 'ready' : 'offline'),
      failed: () => reachable.set('offline'),
    });
  });
}

function answerCall(link: Link) {
  link.onmessage = data => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return link.close();
    }
    const challenge = readChallenge(parsed);
    if (!challenge) return link.close();
    // The same challenge again is a second try, not another one.
    if (incoming.get() && incoming.get()!.room !== challenge.room) return link.send(JSON.stringify({ t: 'busy' }));
    const answer = (reply: Answer) => {
      incoming.set(null);
      link.send(JSON.stringify({ t: reply }));
      if (reply !== 'accept') return;
      addFriend(challenge.from);
      navigate(`/online/${challenge.room}`);
    };
    incoming.set({ ...challenge, answer });
    void notify(`${challenge.from.name} challenges you`, `Time: ${challenge.clock}. Tap to answer.`);
    // The caller gave up.
    link.onclose = () => incoming.get()?.room === challenge.room && incoming.set(null);
  };
}

/** Creates a room, goes to it and asks `friend` to join. */
export function challenge(friend: Friend, options: RoomOptions, clock: string): void {
  outgoing.get()?.cancel();
  setReachable(true);
  const name = settings.get().name || 'Player';
  const room = createOnlineRoom(name, options);
  navigate(`/online/${room}`);

  let line: { close: () => void } | null = null;
  const stop = () => clearTimeout(deadline);
  /** Gives up: the room made for this game goes too. */
  const cancel = () => {
    const unanswered = outgoing.get()?.state !== 'accepted';
    stop();
    line?.close();
    outgoing.set(null);
    if (!unanswered) return;
    // The room made for this game goes too, and so does the page showing it.
    if (location.hash.includes(room)) navigate('/');
    discardHosted(room);
  };
  outgoing.set({ name: friend.name, room, state: 'calling', cancel });
  const finish = (state: 'accepted' | 'declined' | 'busy' | 'unreachable') => {
    stop();
    // The answer is in: hang up once it has had time to settle.
    const done = line;
    setTimeout(() => done?.close(), 1000);
    if (outgoing.get()?.cancel === cancel) outgoing.set({ name: friend.name, room, state, cancel });
  };
  const deadline = setTimeout(() => {
    line?.close();
    finish('unreachable');
  }, ANSWER_MS);
  // Keeps calling until they are there, so they can open the app after hearing about it.
  const call = () => {
    if (outgoing.get()?.cancel !== cancel || outgoing.get()?.state !== 'calling') return;
    line = dial(friend.code, {
      open: link => {
        link.onmessage = data => {
          const reply = (JSON.parse(data) as { t?: string }).t;
          if (reply === 'accept') finish('accepted');
          else if (reply === 'decline') finish('declined');
          else if (reply === 'busy') finish('busy');
        };
        link.onclose = () => void setTimeout(call, 1000);
        link.send(JSON.stringify({ t: 'challenge', from: { code: friends.get().code, name }, room, clock }));
      },
      failed: () => finish('unreachable'),
    });
  };
  call();
}
