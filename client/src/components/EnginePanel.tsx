import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import { makeSquare, opposite, parseUci } from 'chessops/util';
import { isDrop } from 'chessops/types';
import { useEffect, useState } from 'react';
import { formatScore, whiteWin, type Score } from '../../../shared/eval';
import { fenOf, legalMove } from '../../../shared/game';
import type { VariantId } from '../../../shared/variants';
import { useEngine } from '../engine/engine';
import type { Line } from '../engine/uci';
import { plyLabel } from './MoveList';
import { serverInfo } from '../lib/api';
import { setSetting, useSettings } from '../lib/settings';

export function arrow(uci: string, brush: string): DrawShape | null {
  const move = parseUci(uci);
  if (!move) return null;
  return isDrop(move) ? { orig: makeSquare(move.to), brush } : { orig: makeSquare(move.from), dest: makeSquare(move.to), brush };
}

export function pvToSan(pos: Position, pv: string[], limit = 12): string {
  const copy = pos.clone();
  const out: string[] = [];
  for (const uci of pv.slice(0, limit)) {
    const move = legalMove(copy, uci);
    if (!move) break;
    const { number, color } = plyLabel(fenOf(copy), 0);
    const prefix = color === 'white' ? `${number}. ` : out.length ? '' : `${number}… `;
    out.push(prefix + makeSanAndPlay(copy, move));
  }
  return out.join(' ');
}

/** The same position with the other side to move, to see what is being threatened. */
function passFen(pos: Position): string | null {
  if (pos.isCheck() || pos.isEnd()) return null;
  const setup = pos.toSetup();
  setup.turn = opposite(setup.turn);
  setup.epSquare = undefined;
  return makeFen(setup);
}

export function EvalBar({ score, orientation }: { score: Score | null; orientation: 'white' | 'black' }) {
  const white = score ? whiteWin(score) : 50;
  return (
    <div className={`eval-bar ${orientation}`} title={score ? formatScore(score) : 'No evaluation'} data-testid="eval-bar">
      <div className="fill" style={{ height: `${white}%` }} />
      <span>{score ? formatScore(score) : ''}</span>
    </div>
  );
}

/** Completed live searches, so stepping back and forth through a game does not recompute. */
const searched = new Map<string, Line[]>();

export interface LiveAnalysis {
  score: Score | null;
  shapes: DrawShape[];
  panel: React.ReactNode;
}

/** Live engine lines, best-move arrow and threat arrow for the current position. */
export function useLiveAnalysis(pos: Position, variant: VariantId, active: boolean, onPlay: (uci: string) => void): LiveAnalysis {
  const s = useSettings();
  const info = serverInfo.use();
  const engine = useEngine(active);
  const [showThreat, setShowThreat] = useState(false);
  const threatEngine = useEngine(active && showThreat);
  const fen = fenOf(pos);
  const [result, setResult] = useState<{ fen: string; lines: Line[]; done: boolean }>({ fen: '', lines: [], done: false });
  const [threat, setThreat] = useState<{ fen: string; uci: string } | null>(null);
  const [error, setError] = useState('');
  const limit = s.engineLimit === 'depth' ? { depth: s.engineDepth } : { movetime: s.engineSeconds * 1000 };
  const chess960 = variant === 'chess960';

  useEffect(() => {
    if (!engine || pos.isEnd()) return;
    setError('');
    const key = `${fen}|${chess960}|${s.multiPv}|${JSON.stringify(limit)}|${s.strongEngine}`;
    const known = searched.get(key);
    if (known) {
      engine.stop();
      setResult({ fen, lines: known, done: true });
      return;
    }
    // Throttle updates: the engine reports far faster than the screen needs.
    let latest: Line[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current = true;
    engine
      .analyse({ fen, ...limit, multipv: s.multiPv, chess960 }, lines => {
        latest = [...lines];
        timer ??= setTimeout(() => {
          timer = undefined;
          if (current) setResult({ fen, lines: latest, done: false });
        }, 100);
      })
      .then(found => {
        if (!current || !found) return;
        searched.set(key, found.lines);
        if (searched.size > 2000) searched.delete(searched.keys().next().value!);
        setResult({ fen, lines: found.lines, done: true });
      })
      .catch(e => current && setError(e.message));
    return () => {
      current = false;
      clearTimeout(timer);
      engine.stop();
    };
  }, [engine, fen, s.multiPv, s.engineLimit, s.engineDepth, s.engineSeconds]);

  useEffect(() => {
    const passed = passFen(pos);
    setThreat(null);
    if (!threatEngine || !passed) return;
    let current = true;
    threatEngine
      .analyse({ fen: passed, depth: 12, chess960 })
      .then(found => current && found?.bestmove && setThreat({ fen, uci: found.bestmove }))
      .catch(() => {});
    return () => {
      current = false;
      threatEngine.stop();
    };
  }, [threatEngine, fen]);

  const fresh = active && result.fen === fen ? result : null;
  const outcome = pos.outcome();
  const score: Score | null = !active ? null : outcome
    ? outcome.winner ? { mate: 0, cp: outcome.winner === 'white' ? 1 : -1 } : { cp: 0 }
    : fresh?.lines[0]?.score ?? null;
  const shapes: DrawShape[] = [];
  const best = fresh?.lines[0]?.pv[0];
  if (best) shapes.push(arrow(best, 'paleBlue')!);
  if (active && threat?.fen === fen) shapes.push(arrow(threat.uci, 'red')!);
  const top = fresh?.lines[0];

  const panel = active && (
    <div className="engine-panel">
      <div className="row wrap settings-row">
        <label>
          Lines
          <select value={s.multiPv} onChange={e => setSetting('multiPv', Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>
          Limit
          <select value={s.engineLimit} onChange={e => setSetting('engineLimit', e.target.value as 'depth' | 'time')}>
            <option value="depth">Depth</option>
            <option value="time">Time</option>
          </select>
        </label>
        {s.engineLimit === 'depth' ? (
          <label>Depth<input type="number" min={6} max={40} value={s.engineDepth} onChange={e => setSetting('engineDepth', Math.max(1, Math.min(40, Number(e.target.value) || 16)))} /></label>
        ) : (
          <label>Seconds<input type="number" min={0.2} max={120} step={0.5} value={s.engineSeconds} onChange={e => setSetting('engineSeconds', Math.max(0.2, Math.min(120, Number(e.target.value) || 2)))} /></label>
        )}
        <label>
          Hash MB
          <select value={s.engineHash} onChange={e => setSetting('engineHash', Number(e.target.value))}>
            {[16, 32, 64, 128, 256].map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        {info?.strongEngine && (
          <label className="check"><input type="checkbox" checked={s.strongEngine} onChange={e => setSetting('strongEngine', e.target.checked)} /> Strong engine</label>
        )}
        <button className={showThreat ? 'active' : ''} onClick={() => setShowThreat(t => !t)}>Show threat</button>
      </div>
      {error && <p className="warn">{error}</p>}
      <div className="muted" data-testid="engine-stats">
        {outcome ? 'Game over in this position' : top ? `Depth ${top.depth} · ${Math.round(top.nps / 1000)}k nodes/s${fresh!.done ? ' · done' : ''}` : 'Thinking…'}
        {showThreat && !passFen(pos) && ' · no threat view while in check'}
      </div>
      <ol className="lines">
        {fresh?.lines.map(line => (
          <li key={line.multipv}>
            <button onClick={() => line.pv[0] && onPlay(line.pv[0])} title="Play the first move">
              <b>{formatScore(line.score)}</b> {pvToSan(pos, line.pv)}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
  return { score, shapes, panel };
}
