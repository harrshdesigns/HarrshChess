import type { Mistake } from '../lib/training';
import { PhoneControls, type Sheet } from './PhoneControls';
import { Icon } from './Icon';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Color } from 'chessops/types';
import { makeUci } from 'chessops/util';
import { useEffect, useRef, useState } from 'react';
import { CLASS_INFO, THRESHOLDS, type MoveClass } from '../../../shared/analysisConfig';
import { winDrop } from '../../../shared/eval';
import { Game, legalMove } from '../../../shared/game';
import type { VariantId } from '../../../shared/variants';
import { useEngine } from '../engine/engine';
import { evaluate, reviewGame, type Review, type ReviewedMove } from '../engine/review';
import { epdOf, loadOpenings } from '../lib/openings';
import { useSettings } from '../lib/settings';
import { playSound } from '../lib/sounds';
import { arrow, pvToSan } from './EnginePanel';
import { EvalGraph } from './EvalGraph';
import { plyLabel } from './MoveList';
import { Board } from './Board';

export interface ReviewState {
  review: Review | null;
  running: boolean;
  progress: number;
  error: string;
  start: () => void;
  cancel: () => void;
}

export function useReview(variant: VariantId, initialFen: string, ucis: string[], allowed: boolean, depth?: number): ReviewState {
  const s = useSettings();
  const [requested, setRequested] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const engine = useEngine(allowed && requested);
  const line = `${variant}|${initialFen}|${ucis.join(' ')}`;

  useEffect(() => {
    setReview(null);
    setRequested(false);
  }, [line]);

  useEffect(() => {
    if (!engine || !requested) return;
    let cancelled = false;
    // A review needs many positions, so it uses a lighter limit than live analysis.
    const limits = depth ? { depth } : s.engineLimit === 'depth' ? { depth: Math.min(s.engineDepth, 18) } : { movetime: s.engineSeconds * 1000 };
    void (async () => {
      const book = variant === 'standard' ? await loadOpenings() : null;
      const result = await reviewGame(engine, variant, initialFen, ucis, {
        limits,
        isBook: fen => !!book && epdOf(fen) in book,
        onProgress: (done, total) => !cancelled && setProgress(done / total),
        cancelled: () => cancelled,
      });
      if (!cancelled && result) {
        setReview(result);
        setRequested(false);
      }
    })().catch(e => {
      if (!cancelled) {
        setError(e.message);
        setRequested(false);
      }
    });
    return () => {
      cancelled = true;
      engine.stop();
    };
  }, [engine, requested]);

  return {
    review: allowed ? review : null,
    running: requested && allowed,
    progress,
    error,
    start: () => {
      setError('');
      setProgress(0);
      setRequested(true);
    },
    cancel: () => setRequested(false),
  };
}

const KINDS: MoveClass[] = ['best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'blunder'];

export function ReviewPanel({ state, initialFen, ply, names, onSelect, onRetry }: {
  state: ReviewState;
  initialFen: string;
  ply: number;
  names: Record<Color, string>;
  onSelect: (ply: number) => void;
  onRetry: (color: Color) => void;
}) {
  const { review } = state;
  if (state.running) {
    return (
      <div className="review">
        <p>Analysing the game… {Math.round(state.progress * 100)}%</p>
        <progress value={state.progress} max={1} />
        <button onClick={state.cancel}>Cancel</button>
      </div>
    );
  }
  if (!review) {
    return (
      <div className="review">
        <button className="primary" onClick={state.start}><Icon name="chart" />Full game review</button>
        {state.error && <p className="warn">{state.error}</p>}
      </div>
    );
  }
  const key = review.moves.map((m, i) => ({ m, i })).filter(({ m }) => m.drop >= THRESHOLDS.mistake && m.kind !== 'book');
  const moveName = (m: ReviewedMove, i: number) => {
    const { number, color } = plyLabel(initialFen, i);
    return `${number}${color === 'white' ? '.' : '…'} ${m.san}`;
  };
  return (
    <div className="review" data-testid="review">
      <EvalGraph review={review} initialFen={initialFen} ply={ply} onSelect={onSelect} />
      <table>
        <thead>
          <tr><th /><th>{names.white}</th><th>{names.black}</th></tr>
        </thead>
        <tbody>
          <tr><td>Accuracy</td><td>{review.sides.white.accuracy.toFixed(1)}%</td><td>{review.sides.black.accuracy.toFixed(1)}%</td></tr>
          <tr><td>Avg. centipawn loss</td><td>{review.sides.white.acpl}</td><td>{review.sides.black.acpl}</td></tr>
          {KINDS.map(k => (
            <tr key={k}>
              <td><span style={{ color: CLASS_INFO[k].color }}>{CLASS_INFO[k].glyph}</span> {CLASS_INFO[k].label}</td>
              <td>{review.sides.white.counts[k] ?? 0}</td>
              <td>{review.sides.black.counts[k] ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h4>Key moments</h4>
      {key.length ? (
        <ul className="key-moments">
          {key.map(({ m, i }) => (
            <li key={i}>
              <button onClick={() => onSelect(i + 1)}>
                <span style={{ color: CLASS_INFO[m.kind].color }}>{CLASS_INFO[m.kind].glyph}</span> {moveName(m, i)}
                <span className="muted"> −{m.drop.toFixed(0)}% win chance</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="muted">No mistakes or blunders. Nicely played.</p>}
      <div className="row wrap">
        {(['white', 'black'] as const).map(c =>
          review.moves.some(m => m.color === c && (m.kind === 'mistake' || m.kind === 'blunder')) ? (
            <button key={c} onClick={() => onRetry(c)}>Retry {names[c]}'s mistakes</button>
          ) : null,
        )}
      </div>
    </div>
  );
}

/** Replays positions that went wrong and asks for a better move. */
export function RetryMistakes({ items, onDone, onSolved, back = 'Back to analysis' }: {
  items: Mistake[];
  onDone: () => void;
  onSolved?: (mistake: Mistake) => void;
  back?: string;
}) {
  const mistakes = useRef(items).current;
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<'try' | 'checking' | 'wrong' | 'right' | 'shown'>('try');
  const [played, setPlayed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const engine = useEngine();
  const [sheet, setSheet] = useState<Sheet>(null);
  const mistake = mistakes[index]!;
  const { variant, color } = mistake;
  const before = new Game(variant, mistake.fenBefore);
  const after = new Game(variant, mistake.fenBefore);
  if (played) after.play(played);
  const shown = played ? after : before;

  const tryMove = async (input: string) => {
    const move = legalMove(before.pos, input);
    if (!move || !engine) return;
    const uci = makeUci(move);
    setPlayed(uci);
    setStatus('checking');
    let good = uci === mistake.best;
    if (!good && uci !== mistake.uci) {
      const game = new Game(variant, mistake.fenBefore);
      game.play(uci);
      const evaluation = await evaluate(engine, game, { depth: 14 }).catch(() => null);
      good = !!evaluation && winDrop(mistake.before, evaluation.score, color) < THRESHOLDS.inaccuracy;
    }
    setStatus(good ? 'right' : 'wrong');
    if (good) onSolved?.(mistake);
    playSound(good ? 'start' : 'wrong');
  };
  const again = () => {
    setPlayed(null);
    setStatus('try');
    setAttempt(n => n + 1);
  };
  const next = () => {
    if (index + 1 >= mistakes.length) return onDone();
    setIndex(index + 1);
    again();
  };
  const bestArrow: DrawShape[] = status === 'shown' && mistake.best ? [arrow(mistake.best, 'green')!] : [];

  return (
    <div className="game-layout">
      <div className="board-column">
        <Board pos={shown.pos} variant={variant} orientation={color} movable={status === 'try' ? color : null} lastMove={played ?? undefined} shapes={bestArrow} syncKey={`${index}:${attempt}`} onMove={m => void tryMove(m)} />
      </div>
      <PhoneControls sans={[]} initialFen={mistake.fenBefore} ply={0} onSelect={() => {}} sheet={sheet} onSheet={setSheet} label="Retry" icon="undo">
        <b>{status === 'right' ? 'Correct' : status === 'wrong' ? 'Not good enough' : status === 'checking' ? 'Checking…' : `Better than ${mistake.san}?`}</b>
        {status === 'wrong' && <button onClick={again}>Again</button>}
        <button className="primary" onClick={next}>{index + 1 >= mistakes.length ? 'Done' : 'Skip on'}</button>
      </PhoneControls>
      <aside className={`side${sheet ? ' open' : ''}`} data-sheet={sheet}>
        <section className="card in-more">
          <a className="button phone-only" href="#/"><Icon name="home" />Home</a>
        </section>
        <section className="card">
          <h3>Retry your mistakes · {index + 1} of {mistakes.length}</h3>
          <p>You played <b>{mistake.san}</b> here. Find a better move for {color}.</p>
          {status === 'checking' && <p className="muted">Checking…</p>}
          {status === 'wrong' && <p className="warn">Not good enough. Try again.</p>}
          {status === 'right' && <p className="good">Correct, that holds the position.</p>}
          {status === 'shown' && mistake.best && <p>Best was <b>{pvToSan(before.pos, [mistake.best])}</b></p>}
          <div className="row wrap">
            {status === 'wrong' && <button onClick={again}>Try again</button>}
            {status !== 'right' && status !== 'shown' && <button onClick={() => { setPlayed(null); setStatus('shown'); }}>Show answer</button>}
            <button className="primary" onClick={next}>{index + 1 >= mistakes.length ? 'Finish' : 'Next'}</button>
            <button onClick={onDone}>{back}</button>
          </div>
        </section>
      </aside>
    </div>
  );
}
