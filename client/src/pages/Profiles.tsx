import { useEffect, useState } from 'react';
import type { ProfileStats } from '../../../shared/records';
import { ConfirmButton } from '../components/Common';
import { api } from '../lib/api';

export function Profiles() {
  const [profiles, setProfiles] = useState<ProfileStats[]>([]);
  const [name, setName] = useState('');
  const [open, setOpen] = useState('');
  const [message, setMessage] = useState('');
  const reload = () => api.profiles().then(setProfiles, e => setMessage(e.message));
  useEffect(() => {
    void reload();
  }, []);
  const selected = profiles.find(p => p.name === open);

  return (
    <div className="page wide">
      <section className="card">
        <h2>Players</h2>
        <form
          className="row"
          onSubmit={e => {
            e.preventDefault();
            api.addProfile(name).then(() => { setName(''); setMessage(''); void reload(); }, err => setMessage(err.message));
          }}
        >
          <input value={name} maxLength={24} placeholder="New player name" aria-label="New player name" onChange={e => setName(e.target.value)} />
          <button disabled={!name.trim()}>Add player</button>
          <span className="warn">{message}</span>
        </form>
        <table>
          <thead><tr><th>Name</th><th>Elo</th><th>Games</th><th>Won</th><th>Drawn</th><th>Lost</th><th /></tr></thead>
          <tbody>
            {profiles.map(p => (
              <tr key={p.name}>
                <td>{p.name}</td><td>{p.elo}</td><td>{p.games}</td><td>{p.wins}</td><td>{p.draws}</td><td>{p.losses}</td>
                <td className="row">
                  <button onClick={() => setOpen(open === p.name ? '' : p.name)}>Head to head</button>
                  <ConfirmButton onConfirm={() => api.deleteProfile(p.name).then(reload)}>Remove</ConfirmButton>
                </td>
              </tr>
            ))}
            {!profiles.length && <tr><td colSpan={7} className="muted">Players appear here after their first game.</td></tr>}
          </tbody>
        </table>
        <p className="muted">Elo changes only in rated games between two players (not against Stockfish). Deleting a game from history removes its effect.</p>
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
    </div>
  );
}
