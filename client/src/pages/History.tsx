import { useTabs } from '../components/Tabs';
import { useEffect, useState } from 'react';
import { REASON_TEXT } from '../../../shared/game';
import type { GameSummary, StoredGame } from '../../../shared/records';
import { filterGames, joinPgn } from '../../../shared/summary';
import { VARIANT_IDS, VARIANTS } from '../../../shared/variants';
import { ConfirmButton } from '../components/Common';
import { useProfileNames } from '../components/Setup';
import { api } from '../lib/api';
import { deleteDeviceGame, deviceGames, saveDeviceGames } from '../lib/deviceGames';
import { openAnalysis } from '../lib/handoff';
import { STANDALONE } from '../lib/standalone';
import { download } from '../lib/ui';

export function History() {
  const [filter, setFilter] = useState({ q: '', result: '', variant: '', source: '', player: '' });
  const [games, setGames] = useState<GameSummary[]>([]);
  const [message, setMessage] = useState('');
  const [text, setText] = useState('');
  const names = useProfileNames();
  const query = new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString();
  const search = query ? `?${query}` : '';
  const [show, setShow] = useState<'device' | 'host'>('device');
  const device = show === 'device';

  const reload = async () => {
    try {
      setGames(device ? filterGames(deviceGames(), filter) : await api.games(search));
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  useEffect(() => {
    const timer = setTimeout(() => void reload(), 200);
    return () => clearTimeout(timer);
  }, [search, show]);

  const remove = async (id: string) => {
    try {
      if (device) deleteDeviceGame(id);
      else await api.deleteGame(id);
      await reload();
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const importText = async (pgn: string) => {
    try {
      const count = device ? saveDeviceGames(pgn, 'import') : (await api.saveGames(pgn, 'import')).ids.length;
      setMessage(`Imported ${count} game${count === 1 ? '' : 's'}`);
      setText('');
      void reload();
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const tabs = useTabs([['games', 'Games'], ['import', 'Import']] as const);
  const set = (key: keyof typeof filter) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFilter({ ...filter, [key]: e.target.value });

  return (
    <div className="page wide">
      {tabs.bar}
      <section className={`card history${tabs.off('games')}`}>
        <h2>Game history</h2>
        <p className="muted">
          {device
            ? `Games saved in this browser on this device.${STANDALONE ? '' : ' They stay here when the host PC deletes its copy.'}`
            : 'All games stored on the host PC.'}
        </p>
        <div className="row wrap">
          {!STANDALONE && <label>Show<select value={show} onChange={e => { setGames([]); setMessage(''); setShow(e.target.value as typeof show); }}><option value="device">This device</option><option value="host">Host PC</option></select></label>}
          <label>Search<input value={filter.q} onChange={set('q')} placeholder="Name, move, opening…" /></label>
          <label>Player<select value={filter.player} onChange={set('player')}><option value="">Anyone</option>{names.map(n => <option key={n}>{n}</option>)}</select></label>
          <label>Result<select value={filter.result} onChange={set('result')}><option value="">Any</option><option>1-0</option><option>0-1</option><option>1/2-1/2</option><option>*</option></select></label>
          <label>Variant<select value={filter.variant} onChange={set('variant')}><option value="">Any</option>{VARIANT_IDS.map(v => <option key={v} value={v}>{VARIANTS[v].name}</option>)}</select></label>
          <label>Type<select value={filter.source} onChange={set('source')}><option value="">Any</option><option value="lan">LAN and online</option><option value="local">Pass and play</option><option value="computer">Computer</option><option value="import">Imported</option><option value="analysis">Analysis</option></select></label>
        </div>
        <div className="row wrap">
          {device ? (
            <button disabled={!games.length} onClick={() => download('lan-chess-games.pgn', joinPgn(filterGames(deviceGames(), filter)))}>Export {games.length} as PGN</button>
          ) : (
            <a className="button" href={`/api/export.pgn${search}`} download>Export {games.length} as PGN</a>
          )}
          <span className="muted">{message}</span>
        </div>
        <table className="games">
          <thead><tr><th>Date</th><th>White</th><th>Black</th><th>Result</th><th>Variant</th><th>Type</th><th>Moves</th><th /></tr></thead>
          <tbody>
            {games.map(g => (
              <tr key={g.id}>
                <td>{new Date(g.date).toLocaleDateString()}</td>
                <td>{g.white}</td>
                <td>{g.black}</td>
                <td title={g.reason ? REASON_TEXT[g.reason] : ''}>{g.result}</td>
                <td>{VARIANTS[g.variant].name}</td>
                <td>{g.source}{g.rated ? ' · rated' : ''}</td>
                <td>{Math.ceil(g.plies / 2)}</td>
                <td className="row">
                  <button onClick={() => openAnalysis(device ? { pgn: (g as StoredGame).pgn } : { gameId: g.id })}>Replay</button>
                  <ConfirmButton onConfirm={() => void remove(g.id)}>Delete</ConfirmButton>
                </td>
              </tr>
            ))}
            {!games.length && <tr><td colSpan={8} className="muted">No games found.</td></tr>}
          </tbody>
        </table>
      </section>
      <section className={`card${tabs.off('import')}`}>
        <h3>Import PGN</h3>
        <textarea rows={4} value={text} aria-label="PGN to import" placeholder="Paste PGN, or drop a file here" onChange={e => setText(e.target.value)} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void e.dataTransfer.files[0]?.text().then(importText); }} />
        <div className="row wrap">
          <button disabled={!text.trim()} onClick={() => void importText(text)}>Import</button>
          <input type="file" accept=".pgn,text/plain" aria-label="PGN file" onChange={e => void e.target.files?.[0]?.text().then(importText)} />
        </div>
      </section>
    </div>
  );
}
