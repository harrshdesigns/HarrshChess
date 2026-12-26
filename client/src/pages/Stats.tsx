import { useTabs } from '../components/Tabs';
import { useEffect, useMemo, useState } from 'react';
import { computeStats, fensOf, openingFamily, playerNames, winRate, type Tally } from '../../../shared/stats';
import type { Book } from '../../../shared/practice';
import { useAssistLocked } from '../lib/api';
import { deviceGames } from '../lib/deviceGames';
import { loadOpenings, openingOf } from '../lib/openings';
import { useSettings } from '../lib/settings';

const SOURCES = [['', 'All games'], ['lan', 'LAN and online'], ['computer', 'Against bots'], ['local', 'Pass and play'], ['import', 'Imported']] as const;

export function Stats() {
  const s = useSettings();
  const locked = useAssistLocked();
  const games = useMemo(() => deviceGames(), []);
  const names = useMemo(() => playerNames(games), [games]);
  const [chosen, setChosen] = useState('');
  const [source, setSource] = useState('');
  const [book, setBook] = useState<Book | null>(null);
  const tabs = useTabs([['all', 'Overview'], ['colour', 'Colour'], ['variant', 'Variant'], ['opening', 'Opening']] as const);
  const name = chosen || (names.includes(s.name) ? s.name : names[0] ?? '');

  useEffect(() => {
    if (!locked) void loadOpenings().then(setBook);
  }, [locked]);

  // Naming the openings replays every game, so do it once per game.
  const openings = useMemo(() => {
    const found = new Map<string, string | null>();
    if (book && !locked) {
      for (const g of games) {
        const full = g.variant === 'standard' ? openingOf(book, fensOf(g).slice(0, 40)) : null;
        found.set(g.id, full && openingFamily(full));
      }
    }
    return found;
  }, [book, locked, games]);

  const stats = computeStats(source ? games.filter(g => g.source === source) : games, name, g => openings.get(g.id) ?? null);

  if (!names.length) {
    return (
      <div className="page">
        <div className="card empty">
          <h2>Personal stats</h2>
          <p>No finished games on this device yet. <a href="#/">Play one</a> and your win rates appear here.</p>
        </div>
      </div>
    );
  }
  return (
    <div className="page wide">
      {tabs.bar}
      <section className={`card${tabs.off('all')}`}>
        <h2>Personal stats</h2>
        <p className="muted">From the games saved on this device. A draw counts as half a win.</p>
        <div className="row wrap">
          <label>Player<select value={name} onChange={e => setChosen(e.target.value)}>{names.map(n => <option key={n}>{n}</option>)}</select></label>
          <label>Games<select value={source} onChange={e => setSource(e.target.value)}>{SOURCES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        </div>
        <div className="tiles-row" data-testid="totals">
          <Figure label="Games" value={stats.total.games} />
          <Figure label="Win rate" value={`${winRate(stats.total)}%`} />
          <Figure label="Wins" value={stats.total.wins} />
          <Figure label="Draws" value={stats.total.draws} />
          <Figure label="Losses" value={stats.total.losses} />
        </div>
        <div className="legend"><span><i className="win" /> Wins</span><span><i className="draw" /> Draws</span><span><i className="loss" /> Losses</span></div>
      </section>
      <div className={`pane${tabs.off('colour')}`}><Table title="By colour" rows={stats.colours} /></div>
      <div className={`pane${tabs.off('variant')}`}><Table title="By variant" rows={stats.variants} /></div>
      <div className={`pane${tabs.off('opening')}`}>
      {locked ? (
        <section className="card"><h3>By opening</h3><p className="muted">Opening names are off while a live game is running.</p></section>
      ) : (
        <Table title="By opening (standard chess)" rows={stats.openings.slice(0, 25)} />
      )}
      </div>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string | number }) {
  return <div className="figure"><b>{value}</b><span>{label}</span></div>;
}

function Table({ title, rows }: { title: string; rows: Tally[] }) {
  return (
    <section className="card">
      <h3>{title}</h3>
      <table className="stats">
        <thead><tr><th /><th>Games</th><th>W / D / L</th><th>Results</th><th>Win rate</th></tr></thead>
        <tbody>
          {rows.map(t => (
            <tr key={t.label}>
              <th scope="row">{t.label}</th>
              <td>{t.games}</td>
              <td>{t.wins} / {t.draws} / {t.losses}</td>
              <td className="bar-cell">
                <div className="wdl" role="img" aria-label={`${t.wins} wins, ${t.draws} draws, ${t.losses} losses`}>
                  {(['wins', 'draws', 'losses'] as const).map(k => t[k] > 0 && <i key={k} className={k === 'wins' ? 'win' : k === 'draws' ? 'draw' : 'loss'} style={{ flexGrow: t[k] }} />)}
                </div>
              </td>
              <td><b>{t.games ? `${winRate(t)}%` : '–'}</b></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={5} className="muted">Nothing to show yet.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}
