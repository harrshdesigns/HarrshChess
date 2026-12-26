import { Friends } from '../components/Friends';
import { useTabs } from '../components/Tabs';
import { Icon } from '../components/Icon';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { TimeControl } from '../../../shared/clock';
import { timed } from '../../../shared/clock';
import { createPosition, initialFen } from '../../../shared/variants';
import { Board } from '../components/Board';
import { CODE_LENGTH, normalizeCode, type RoomOptions } from '../../../shared/protocol';
import { CopyButton } from '../components/Common';
import { OpenGames } from '../components/OpenGames';
import { chess960Number, NameInput, PositionFields, TimeControlPicker, type PositionChoice } from '../components/Setup';
import { serverInfo } from '../lib/api';
import { createOnlineRoom } from '../lib/online';
import { createRoom } from '../lib/room';
import { STANDALONE } from '../lib/standalone';
import { setSetting, useSettings } from '../lib/settings';
import { readLocal, writeLocal } from '../lib/store';
import { navigate } from '../lib/ui';

/** An address to open on the other device, as text and as a QR code. */
export function ShareLink({ url, label, children }: { url: string; label: string; children?: React.ReactNode }) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    void QRCode.toDataURL(url, { margin: 1, width: 180 }).then(setQr);
  }, [url]);
  return (
    <div className="lan">
      {qr && <img className="qr" src={qr} alt={`QR code for ${url}`} width={140} height={140} />}
      <div>
        <p>{label}</p>
        {children ?? <p className="share-url">{url}</p>}
        <CopyButton text={url}>Copy {children ? 'address' : 'link'}</CopyButton>
      </div>
    </div>
  );
}

export function LanAddresses() {
  const info = serverInfo.use();
  const [chosen, setChosen] = useState(0);
  const url = info?.urls[chosen]?.url ?? info?.urls[0]?.url;
  if (!info) return <p className="muted">Looking for the server…</p>;
  if (!url) return <p className="warn">No network found. Connect both PCs to a router, hotspot or a direct cable, then restart the server.</p>;
  return (
    <ShareLink url={url} label="On the other PC, open:">
      {info.urls.map((u, i) => (
        <div className="row" key={u.url}>
          <button className={`url${i === chosen ? ' active' : ''}`} onClick={() => setChosen(i)}>{u.url}</button>
          <span className="muted">{u.name}</span>
        </div>
      ))}
    </ShareLink>
  );
}

interface Saved {
  color: RoomOptions['color'];
  timeControl: TimeControl;
  position: PositionChoice;
  rated: boolean;
  graceSec: number;
}

const startPosition = createPosition('standard', initialFen('standard'));

export function Home({ startFen }: { startFen?: PositionChoice }) {
  const info = serverInfo.use();
  const s = useSettings();
  const tabs = useTabs([['play', 'Play'], ['join', 'Join game'], ['host', 'Create game']] as const);
  const [form, setForm] = useState<Saved>(() => {
    const saved = readLocal<Saved>('lanchess:room-form', {
      color: 'random', timeControl: timed(5, 3), position: { variant: 'standard', startFen: '', chess960: '' }, rated: false, graceSec: 60,
    });
    return { ...saved, position: startFen ?? { ...saved.position, startFen: '' } };
  });
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const patch = (p: Partial<Saved>) => setForm(f => ({ ...f, ...p }));
  const [chosenOnline, setChosenOnline] = useState(() => readLocal('lanchess:play-online', false));
  // The website has no LAN server behind it, so online is the only way there.
  const online = STANDALONE || chosenOnline;
  const choose = (value: boolean) => {
    writeLocal('lanchess:play-online', value);
    setChosenOnline(value);
    setError('');
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    writeLocal('lanchess:room-form', form);
    try {
      const options: RoomOptions = {
        color: form.color,
        timeControl: form.timeControl,
        variant: form.position.variant,
        rated: form.rated,
        graceSec: form.graceSec,
        startFen: form.position.startFen.trim() || undefined,
        chess960: chess960Number(form.position),
      };
      if (online) navigate(`/online/${createOnlineRoom(s.name, options)}`);
      else navigate(`/room/${await createRoom(s.name, options)}`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const join = (watch: boolean) => {
    if (code.length === CODE_LENGTH) navigate(`/${online ? 'online' : 'room'}/${code}${watch ? '/watch' : ''}`);
    else setError(`Room codes have ${CODE_LENGTH} characters`);
  };

  return (
    <div className="page home">
      {tabs.bar}
      <div className={`hero${tabs.off('play')}`}>
        <div className="hero-board" aria-hidden="true">
          <Board pos={startPosition} variant="standard" orientation="white" />
        </div>
        <div className="hero-actions">
          <h1>Play Chess</h1>
          <p>{STANDALONE ? 'Play a friend online, device to device. The rest works offline.' : 'Two PCs, one room code. Play over your network or the internet.'}</p>
          <button className="play-choice" onClick={() => { tabs.setTab('join'); document.getElementById('friend')?.scrollIntoView({ behavior: 'smooth' }); }}>
            <Icon name="users" size={30} /><span><b>Play a Friend</b><small>Challenge them, or use a room code</small></span>
          </button>
          <a className="play-choice" href="#/computer"><Icon name="cpu" size={30} /><span><b>Play Bots</b><small>16 opponents, 250 to 3200</small></span></a>
          <a className="play-choice" href="#/puzzles"><Icon name="puzzle" size={30} /><span><b>Solve Puzzles</b><small>Offline, by rating and theme</small></span></a>
          <a className="play-choice phone-choice" href="#/local"><Icon name="users" size={30} /><span><b>Pass and play</b><small>Two players, one phone</small></span></a>
        </div>
      </div>
      <div className={`pane${tabs.off('play')}`}><OpenGames /></div>
      {!STANDALONE && (
        <div className={`row where${tabs.tab === 'play' ? ' off-tab' : ''}`} role="group" aria-label="Where to play">
          <button aria-pressed={!online} className={online ? '' : 'active'} onClick={() => choose(false)}>On this network</button>
          <button aria-pressed={online} className={online ? 'active' : ''} onClick={() => choose(true)}>Over the internet</button>
        </div>
      )}
      <section className={`card${tabs.off('join')}`} id="friend">
        <Friends title="Challenge a friend" />
      </section>

      <section className={`card${tabs.off('join')}`}>
        <h2>Join a game</h2>
        <NameInput value={s.name} onChange={v => setSetting('name', v)} />
        <label>
          Room code
          <input
            className="code-input"
            value={code}
            maxLength={CODE_LENGTH}
            placeholder="ABC234"
            autoCapitalize="characters"
            onChange={e => setCode(normalizeCode(e.target.value))}
            onKeyDown={e => e.key === 'Enter' && join(false)}
          />
        </label>
        <div className="row">
          <button className="primary" onClick={() => join(false)}>Join</button>
          <button onClick={() => join(true)}>Watch</button>
        </div>
        {error && <p className="warn" role="alert">{error}</p>}
      </section>

      {online || info?.isHost ? (
        <form className={`card${tabs.off('host')}`} onSubmit={create}>
          <h2>{online ? 'Create an online game' : 'Host a LAN game'}</h2>
          <PositionFields value={form.position} onChange={position => patch({ position })} />
          <TimeControlPicker value={form.timeControl} onChange={timeControl => patch({ timeControl })} />
          <label>
            I play
            <select value={form.color} onChange={e => patch({ color: e.target.value as Saved['color'] })}>
              <option value="random">Random colour</option>
              <option value="white">White</option>
              <option value="black">Black</option>
            </select>
          </label>
          <label>
            Disconnect grace (seconds the clock waits)
            <input type="number" min={0} max={3600} value={form.graceSec} onChange={e => patch({ graceSec: Math.max(0, Math.min(3600, Math.floor(Number(e.target.value) || 0))) })} />
          </label>
          <label className="check"><input type="checkbox" checked={form.rated} onChange={e => patch({ rated: e.target.checked })} /> Rated (updates local Elo)</label>
          <button className="primary">Create room</button>
        </form>
      ) : (
        info && (
          <section className={`card${tabs.off('host')}`}>
            <h2>Hosting</h2>
            <p>Rooms are created on the host PC. Ask for the 6 character room code and join on the left.</p>
          </section>
        )
      )}

      {!online && info?.isHost && (
        <section className={`card${tabs.off('host')}`}>
          <h2>Connect the other PC</h2>
          <LanAddresses />
        </section>
      )}

      <section className="card tiles">
        <h2>Play on this device</h2>
        <a className="tile" href="#/local"><Icon name="users" size={22} /><b>Pass and play</b><span>Two players, one screen</span></a>
        <a className="tile" href="#/computer"><Icon name="cpu" size={22} /><b>Play Bots</b><span>Rated 250 to 3200</span></a>
        <a className="tile" href="#/practice"><Icon name="book" size={22} /><b>Opening practice</b><span>Drill a line against Stockfish</span></a>
        <a className="tile" href="#/analysis"><Icon name="search" size={22} /><b>Analysis board</b><span>Free play, engine and review</span></a>
        <a className="tile" href="#/puzzles"><Icon name="puzzle" size={22} /><b>Puzzles</b><span>Offline, by rating and theme</span></a>
        <a className="tile" href="#/editor"><Icon name="edit" size={22} /><b>Position editor</b><span>Set up any position</span></a>
        <a className="tile" href="#/stats"><Icon name="chart" size={22} /><b>Personal stats</b><span>Win rates by colour, variant, opening</span></a>
      </section>
    </div>
  );
}
