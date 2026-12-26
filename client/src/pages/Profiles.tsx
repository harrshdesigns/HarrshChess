import { Friends } from '../components/Friends';
import { Awards } from '../components/Awards';
import { useTabs } from '../components/Tabs';
import { useEffect, useState } from 'react';
import { BOTS, isBotName } from '../../../shared/bots';
import { botLadder, DEFAULT_RATING } from '../../../shared/ladder';
import { asTitle, cleanName, MAX_NAME, TITLES } from '../../../shared/protocol';
import type { ProfileStats } from '../../../shared/records';
import { BotFace } from '../components/Bots';
import { ConfirmButton } from '../components/Common';
import { ProfileFace, TitleTag } from '../components/Profile';
import { RatingGraph } from '../components/RatingGraph';
import { api } from '../lib/api';
import { deviceGames } from '../lib/deviceGames';
import { openAnalysis } from '../lib/handoff';
import { cards, COLOURS, FACES, LEVELS, playAs, removeCard, saveCard } from '../lib/profiles';
import { useSettings } from '../lib/settings';

export function Profiles() {
  const s = useSettings();
  const all = cards.use();
  const me = cleanName(s.name);
  const card = all[me] ?? {};
  const games = deviceGames();
  const ladder = botLadder(games, me || 'Player', card.start ?? DEFAULT_RATING);
  const mine = games.filter(g => g.white === (me || 'Player') || g.black === (me || 'Player')).slice(0, 10);
  const mineProfiles = [...new Set([...Object.keys(all), ...(me ? [me] : [])])];

  const tabs = useTabs([['me', 'Me'], ['friends', 'Friends'], ['ladder', 'Ladder'], ['games', 'Games'], ['players', 'Players'], ['awards', 'Awards']] as const);

  return (
    <div className="page wide">
      {tabs.bar}
      <section className={`card profile-head${tabs.off('me')}`}>
        <ProfileFace name={me || 'Player'} size={112} />
        <div>
          <h1><TitleTag title={card.title} /> {me || 'Guest'}</h1>
          <div className="tiles-row">
            <div className="figure"><b data-testid="bot-rating">{ladder.rating}</b><span>Bot rating</span></div>
            <div className="figure"><b>{ladder.wins}/{ladder.draws}/{ladder.losses}</b><span>Won / drawn / lost</span></div>
            <div className="figure"><b>👑 {ladder.beaten.size}</b><span>of {BOTS.length} bots beaten</span></div>
          </div>
        </div>
      </section>

      <section className={`card${tabs.off('friends')}`}>
        <Friends />
      </section>

      <section className={`card${tabs.off('me')}`}>
        <h2>Profiles on this device</h2>
        <div className="row wrap">
          {mineProfiles.map(name => (
            <button key={name} className={`who${name === me ? ' active' : ''}`} aria-pressed={name === me} onClick={() => playAs(name)}>
              <ProfileFace name={name} size={28} /><TitleTag title={all[name]?.title} />{name}
            </button>
          ))}
          {!mineProfiles.length && <span className="muted">Create one to keep your own rating.</span>}
        </div>
        <NewProfile />
        {me && (
          <details className="loader">
            <summary>Change title or picture</summary>
            <label>
              Title
              <select value={card.title ?? ''} onChange={e => saveCard(me, { title: asTitle(e.target.value) })}>
                <option value="">No title</option>
                {TITLES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <div className="row wrap picker">
              {FACES.map(face => <button key={face} className={card.face === face ? 'active' : ''} aria-label={`Picture ${face}`} onClick={() => saveCard(me, { face })}>{face}</button>)}
            </div>
            <div className="row wrap picker">
              {COLOURS.map(colour => <button key={colour} className={card.colour === colour ? 'active' : ''} aria-label={`Colour ${colour}`} style={{ background: colour }} onClick={() => saveCard(me, { colour })} />)}
            </div>
            <p className="muted">Titles are your own choice and are shown to people you play.</p>
          </details>
        )}
      </section>

      <section className={`card${tabs.off('me')}`}>
        <h2>Rating against bots</h2>
        <RatingGraph ladder={ladder} />
      </section>

      <section className={`card${tabs.off('ladder')}`}>
        <h2>Bot ladder</h2>
        <div className="ladder">
          {BOTS.map(bot => (
            <a key={bot.id} href={`#/computer/${bot.id}`} className={ladder.beaten.has(bot.id) ? 'beaten' : ''} title={ladder.beaten.has(bot.id) ? `You have beaten ${bot.name}` : `Play ${bot.name}`}>
              <BotFace bot={bot} size={44} />
              <span><b>{bot.name}</b><small>{bot.elo}</small></span>
              {ladder.beaten.has(bot.id) && <i aria-label="beaten">👑</i>}
            </a>
          ))}
        </div>
      </section>

      {!mine.length && <p className={`card muted phone-only${tabs.off('games')}`}>No games yet. Play one and it appears here.</p>}
      {mine.length > 0 && (
        <section className={`card${tabs.off('games')}`}>
          <h2>Recent games</h2>
          <table className="games">
            <thead><tr><th>Date</th><th>White</th><th>Black</th><th>Result</th><th /></tr></thead>
            <tbody>
              {mine.map(g => (
                <tr key={g.id}>
                  <td>{new Date(g.date).toLocaleDateString()}</td><td>{g.white}</td><td>{g.black}</td><td>{g.result}</td>
                  <td>
                    {g.variant === 'standard' || g.variant === 'chess960'
                      ? <button onClick={() => openAnalysis({ pgn: g.pgn, review: true })}>Review</button>
                      : <button onClick={() => openAnalysis({ pgn: g.pgn })}>Replay game</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <div className={`pane${tabs.off('players')}`}><Players /></div>

      <section className={`card${tabs.off('awards')}`}>
        <Awards player={me || 'Player'} />
      </section>
    </div>
  );
}

function NewProfile() {
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [start, setStart] = useState(DEFAULT_RATING);
  const [message, setMessage] = useState('');
  return (
    <form
      className="row wrap new-profile"
      onSubmit={e => {
        e.preventDefault();
        const clean = cleanName(name);
        if (!clean || isBotName(clean)) return setMessage('Choose another name');
        if (cards.get()[clean]) return setMessage('That profile already exists');
        saveCard(clean, { title: asTitle(title), start });
        playAs(clean);
        // Also listed among the players; already being there is fine.
        void Promise.resolve(api.addProfile(clean)).catch(() => {});
        setName('');
        setTitle('');
        setMessage('');
      }}
    >
      <label>Name<input value={name} maxLength={MAX_NAME} aria-label="Profile name" onChange={e => setName(e.target.value)} /></label>
      <label>
        Title
        <select value={title} aria-label="Profile title" onChange={e => setTitle(e.target.value)}>
          <option value="">No title</option>
          {TITLES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <label>
        Level
        <select value={start} aria-label="Starting level" onChange={e => setStart(Number(e.target.value))}>
          {LEVELS.map(l => <option key={l.rating} value={l.rating}>{l.label} ({l.rating})</option>)}
        </select>
      </label>
      <button className="primary" disabled={!name.trim()}>Create profile</button>
      <span className="warn" role="alert">{message}</span>
    </form>
  );
}

/** Everyone who has played here, with their rating in games between people. */
function Players() {
  const all = cards.use();
  const [profiles, setProfiles] = useState<ProfileStats[]>([]);
  const [name, setName] = useState('');
  const [open, setOpen] = useState('');
  const [message, setMessage] = useState('');
  const reload = () => api.profiles().then(setProfiles, e => setMessage(e.message));
  useEffect(() => {
    void reload();
  }, [Object.keys(all).length]);
  const selected = profiles.find(p => p.name === open);

  return (
    <>
      <section className="card">
        <h2>Players</h2>
        <form
          className="row"
          onSubmit={e => {
            e.preventDefault();
            api.addProfile(name).then(() => { setName(''); setMessage(''); void reload(); }, err => setMessage(err.message));
          }}
        >
          <input value={name} maxLength={MAX_NAME} placeholder="New player name" aria-label="New player name" onChange={e => setName(e.target.value)} />
          <button disabled={!name.trim()}>Add player</button>
          <span className="warn">{message}</span>
        </form>
        <table className="games">
          <thead><tr><th>Name</th><th>Elo</th><th>Games</th><th>Won</th><th>Drawn</th><th>Lost</th><th /></tr></thead>
          <tbody>
            {profiles.map(p => (
              <tr key={p.name}>
                <td><TitleTag title={all[p.name]?.title} /> {p.name}</td><td>{p.elo}</td><td>{p.games}</td><td>{p.wins}</td><td>{p.draws}</td><td>{p.losses}</td>
                <td className="row">
                  <button onClick={() => setOpen(open === p.name ? '' : p.name)}>Head to head</button>
                  <ConfirmButton onConfirm={() => { removeCard(p.name); void Promise.resolve(api.deleteProfile(p.name)).then(reload); }}>Remove</ConfirmButton>
                </td>
              </tr>
            ))}
            {!profiles.length && <tr><td colSpan={7} className="muted">Players appear here after their first game.</td></tr>}
          </tbody>
        </table>
        <p className="muted">This Elo changes only in rated games between two people. Deleting a game from history removes its effect.</p>
      </section>
      {selected && (
        <section className="card">
          <h3>{selected.name}: head to head</h3>
          <table>
            <thead><tr><th>Opponent</th><th>Won</th><th>Drawn</th><th>Lost</th></tr></thead>
            <tbody>
              {Object.entries(selected.headToHead).map(([other, r]) => <tr key={other}><td>{other}</td><td>{r.wins}</td><td>{r.draws}</td><td>{r.losses}</td></tr>)}
              {!Object.keys(selected.headToHead).length && <tr><td colSpan={4} className="muted">No games yet.</td></tr>}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
