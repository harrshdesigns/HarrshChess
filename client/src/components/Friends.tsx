import { useState } from 'react';
import { timed, type TimeControl } from '../../../shared/clock';
import { friendCode, showCode } from '../../../shared/friends';
import { MAX_NAME } from '../../../shared/protocol';
import { addFriend, challenge, friends, reachable, removeFriend, setReachable } from '../lib/friends';
import { CopyButton, ConfirmButton } from './Common';

const CLOCKS = [
  { name: '3 + 2', control: timed(3, 2) },
  { name: '5 + 3', control: timed(5, 3) },
  { name: '10 + 5', control: timed(10, 5) },
  { name: 'No clock', control: { type: 'unlimited' } as TimeControl },
];

const STATUS = {
  off: '',
  connecting: 'Connecting…',
  ready: 'Friends can challenge you while the app is open.',
  elsewhere: 'Another window of this app is already taking challenges.',
  offline: 'No internet connection. Trying again…',
};

export function Friends({ title = 'Friends' }: { title?: string }) {
  const mine = friends.use();
  const state = reachable.use();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [clock, setClock] = useState(1);
  const [error, setError] = useState('');

  if (!mine.on) {
    return (
      <>
        <h2>{title}</h2>
        <p className="muted">
          Add friends by their code and challenge them from here. It needs the internet, and both of you need the app open.
          While it is on, the app stays connected to a public relay (EMQX) so friends can reach you.
        </p>
        <button className="primary" onClick={() => setReachable(true)}>Turn on challenges</button>
      </>
    );
  }

  return (
    <div className="friends">
      <h2>{title}</h2>
      <div className="friend-code">
        <span className="muted">Your friend code</span>
        <b data-testid="friend-code" translate="no">{showCode(mine.code)}</b>
        <CopyButton text={() => `Add me on LAN Chess. My friend code is ${showCode(mine.code)}`}>Copy invite</CopyButton>
      </div>
      <p className="muted" data-testid="friend-status">{STATUS[state]}</p>
      {!mine.list.length && <p className="muted">Add a friend below, then challenge them from here.</p>}

      {mine.list.length > 0 && (
        <label>
          Challenge with
          <select value={clock} onChange={e => setClock(Number(e.target.value))}>
            {CLOCKS.map((c, i) => <option key={c.name} value={i}>{c.name}</option>)}
          </select>
        </label>
      )}
      <ul className="friend-list">
        {mine.list.map(friend => (
          <li key={friend.code}>
            <span translate="no"><b>{friend.name}</b><small>{showCode(friend.code)}</small></span>
            <button
              className="primary"
              onClick={() => {
                try {
                  challenge(friend, { color: 'random', timeControl: CLOCKS[clock]!.control, variant: 'standard', rated: false, graceSec: 60 }, CLOCKS[clock]!.name);
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              Challenge
            </button>
            <ConfirmButton onConfirm={() => removeFriend(friend.code)}>Remove</ConfirmButton>
          </li>
        ))}
      </ul>

      <form
        className="row wrap"
        onSubmit={e => {
          e.preventDefault();
          const found = friendCode(code);
          if (!found) return setError('A friend code has 10 letters and numbers');
          if (found === mine.code) return setError('That is your own code');
          addFriend({ code: found, name });
          setName('');
          setCode('');
          setError('');
        }}
      >
        <label>Friend’s name<input value={name} maxLength={MAX_NAME} onChange={e => setName(e.target.value)} /></label>
        <label>Friend code<input value={code} autoCapitalize="characters" placeholder="ABCDE-FGHJK" onChange={e => setCode(e.target.value)} /></label>
        <button disabled={!name.trim() || !code.trim()}>Add friend</button>
      </form>
      {error && <p className="warn" role="alert">{error}</p>}
      <button onClick={() => setReachable(false)}>Turn off challenges</button>
    </div>
  );
}
