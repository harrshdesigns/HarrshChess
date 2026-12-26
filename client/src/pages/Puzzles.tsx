import { dailyIndex, dayOf, streakNow } from '../../../shared/training';
import { daily, rushBest, saveRush, solvedToday } from '../lib/training';
import { useKeys } from '../lib/ui';
import { PhoneControls, useViewPly, type Sheet } from '../components/PhoneControls';
import { Icon } from '../components/Icon';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Color } from 'chessops/types';
import { makeSquare, makeUci, opposite, parseUci } from 'chessops/util';
import { isDrop } from 'chessops/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Game, legalMove } from '../../../shared/game';
import { createPosition } from '../../../shared/variants';
import { Board } from '../components/Board';
import { ViewToggles } from '../components/Common';
import { arrow } from '../components/EnginePanel';
import { useAssistLocked } from '../lib/api';
import { openAnalysis } from '../lib/handoff';
import { inMiniWindow, MiniButton, useHandover, useResumed } from '../lib/mini';
import { useSettings } from '../lib/settings';
import { playSound, soundForSan } from '../lib/sounds';
import { createStore, readLocal, writeLocal } from '../lib/store';

export type Puzzle = [id: string, fen: string, moves: string, rating: number, themes: string];

interface Progress {
  rating: number;
  solved: string[];
  failed: string[];
}

const progress = createStore<Progress>(readLocal('lanchess:puzzles', { rating: 1500, solved: [], failed: [] }), v => writeLocal('lanchess:puzzles', v));

interface SolveState {
  step: number;
  wrong: string | null;
  alternative: string | null;
  status: 'solving' | 'solved';
  hint: boolean;
  mistakes: boolean;
  shownSolution: boolean;
  flipped: boolean;
}

/** The puzzle on the board, as handed to or from the miniplayer. */
interface Handed {
  puzzle: Puzzle;
  theme: string;
  solve: SolveState;
}

// Puzzles solved in the miniplayer count in the main window too.
window.addEventListener('storage', e => {
  if (e.key === 'lanchess:puzzles') progress.set(p => readLocal('lanchess:puzzles', p));
});

const spaced = (theme: string) => theme.replace(/([A-Z0-9]+)/g, ' $1').toLowerCase().trim();

/** Practice with filters, or one of the two challenges. */
export function Puzzles({ mode }: { mode?: string }) {
  if (mode === 'daily') return <DailyPuzzle />;
  if (mode === 'rush') return <Rush />;
  return <Practise />;
}

export function usePuzzles() {
  const [all, setAll] = useState<Puzzle[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/data/puzzles.json')
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('Puzzle data is missing. Run "npm run data".'))))
      .then(setAll)
      .catch(e => setError(e.message));
  }, []);
  return { all, error };
}

const Modes = () => (
  <div className="row wrap modes">
    <a className="button" href="#/puzzles">Practice</a>
    <a className="button" href="#/puzzles/daily">Daily puzzle</a>
    <a className="button" href="#/puzzles/rush">Puzzle rush</a>
  </div>
);

const Waiting = ({ error }: { error: string }) => <div className="page">{error ? <p className="warn">{error}</p> : <p>Loading puzzles…</p>}</div>;

function DailyPuzzle() {
  const { all, error } = usePuzzles();
  const today = dayOf(new Date());
  const [streak, setStreak] = useState(() => streakNow(daily(), today));
  const [done, setDone] = useState(() => daily().last === today);
  const [attempt, setAttempt] = useState(0);
  if (!all) return <Waiting error={error} />;
  const pool = all.filter(p => p[3] >= 900 && p[3] <= 1700);
  return (
    <Solve
      key={attempt}
      puzzle={pool[dailyIndex(today, pool.length)]!}
      theme=""
      onNext={() => setAttempt(n => n + 1)}
      onSolved={shown => {
        if (shown) return;
        solvedToday();
        setStreak(streakNow(daily(), today));
        setDone(true);
      }}
      filters={
        <section className="card">
          <h3>Daily puzzle</h3>
          <p data-testid="streak">{done ? 'Done for today.' : 'Solve it to keep your streak.'} Streak: <b>{streak}</b> · best {daily().best}</p>
          <Modes />
        </section>
      }
    />
  );
}

/** As many as possible before the clock or three mistakes stop it. */
function Rush() {
  const { all, error } = usePuzzles();
  const [run, setRun] = useState<{ minutes: number; ends: number; queue: Puzzle[] } | null>(null);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [strikes, setStrikes] = useState(0);
  const [left, setLeft] = useState(0);
  const over = !!run && (strikes >= 3 || left <= 0 || index >= run.queue.length);

  useEffect(() => {
    if (!run) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((run.ends - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [run]);
  useEffect(() => {
    if (over) saveRush(run.minutes, score);
  }, [over]);

  if (!all) return <Waiting error={error} />;
  const start = (minutes: number) => {
    // Each one a little harder than the one before.
    const queue: Puzzle[] = [];
    for (let rating = 500; rating < 2600; rating += 35) {
      const pool = all.filter(p => p[3] >= rating && p[3] < rating + 70 && !queue.includes(p));
      if (pool.length) queue.push(pool[Math.floor(Math.random() * pool.length)]!);
    }
    setRun({ minutes, ends: Date.now() + minutes * 60_000, queue });
    setLeft(minutes * 60);
    setIndex(0);
    setScore(0);
    setStrikes(0);
  };

  if (!run || over) {
    return (
      <div className="page narrow">
        <section className="card rush">
          <h2>Puzzle rush</h2>
          {over && <p data-testid="rush-score">You solved <b>{score}</b>.</p>}
          <p className="muted">Solve as many as you can. Three mistakes end the run.</p>
          {[3, 5].map(minutes => (
            <button key={minutes} className="primary big" onClick={() => start(minutes)}>{minutes} minutes · best {rushBest()[minutes] ?? 0}</button>
          ))}
          <Modes />
        </section>
      </div>
    );
  }
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <Solve
      key={index}
      puzzle={run.queue[index]!}
      theme=""
      onNext={() => setIndex(i => i + 1)}
      rush={{
        status: `${clock} · ${score} solved · ${'✗'.repeat(strikes)}`,
        onResult: ok => {
          if (ok) setScore(n => n + 1);
          else setStrikes(n => n + 1);
          setIndex(i => i + 1);
        },
      }}
      filters={
        <section className="card">
          <h3>Puzzle rush</h3>
          <p data-testid="rush">{clock} left · {score} solved · {strikes} of 3 mistakes</p>
          <button onClick={() => setRun(null)}>Stop</button>
        </section>
      }
    />
  );
}

function Practise() {
  const resumed = useResumed<Handed>('puzzles');
  const keep = useRef(!!resumed);
  const { all, error } = usePuzzles();
  const [min, setMin] = useState(() => readLocal('lanchess:puzzle-min', 800));
  const [max, setMax] = useState(() => readLocal('lanchess:puzzle-max', 1800));
  const [theme, setTheme] = useState(resumed?.theme ?? '');
  const [current, setCurrent] = useState<{ puzzle: Puzzle; key: number } | null>(resumed ? { puzzle: resumed.puzzle, key: 0 } : null);
  const mine = progress.use();

  const themes = useMemo(() => [...new Set(all?.flatMap(p => p[4].split(' ')) ?? [])].sort(), [all]);
  const matching = useMemo(
    () => all?.filter(p => p[3] >= min && p[3] <= max && (!theme || p[4].split(' ').includes(theme))) ?? [],
    [all, min, max, theme],
  );

  const next = () => {
    const done = new Set(progress.get().solved);
    const fresh = matching.filter(p => !done.has(p[0]) && p[0] !== current?.puzzle[0]);
    const pool = fresh.length ? fresh : matching;
    const puzzle = pool[Math.floor(Math.random() * pool.length)];
    setCurrent(puzzle ? { puzzle, key: Date.now() } : null);
  };

  useEffect(() => {
    writeLocal('lanchess:puzzle-min', min);
    writeLocal('lanchess:puzzle-max', max);
    if (!all) return;
    // The first load keeps a puzzle that was handed over.
    if (keep.current) keep.current = false;
    else if (matching.length) next();
    else setCurrent(null);
  }, [all, min, max, theme]);

  const filters = (
    <section className="card">
      <h3>Puzzles</h3>
      <Modes />
      <div className="row">
        <label>Min rating<input type="number" step={100} value={min} onChange={e => setMin(Number(e.target.value) || 0)} /></label>
        <label>Max rating<input type="number" step={100} value={max} onChange={e => setMax(Number(e.target.value) || 0)} /></label>
      </div>
      <label>
        Theme
        <select value={theme} onChange={e => setTheme(e.target.value)}>
          <option value="">Any theme</option>
          {themes.map(t => <option key={t} value={t}>{spaced(t)}</option>)}
        </select>
      </label>
      <p className="muted">
        {matching.length} puzzles match · your puzzle rating {Math.round(mine.rating)} · solved {mine.solved.length}
      </p>
    </section>
  );

  if (error) return <div className="page"><p className="warn">{error}</p></div>;
  if (!all) return <div className="page"><p>Loading puzzles…</p></div>;
  if (!current) return <div className="page narrow">{filters}<p>No puzzles match these filters.</p></div>;
  return (
    <Solve
      key={current.key}
      puzzle={current.puzzle}
      initial={current.key === 0 ? resumed?.solve : undefined}
      theme={theme}
      onNext={next}
      filters={filters}
    />
  );
}

export function Solve({ puzzle, initial, theme, onNext, filters, onSolved, rush }: {
  puzzle: Puzzle;
  initial?: SolveState;
  theme: string;
  onNext: () => void;
  filters: React.ReactNode;
  /** `shown` = the solution was revealed. */
  onSolved?: (shown: boolean) => void;
  /** One try, no help, on to the next. */
  rush?: { status: string; onResult: (ok: boolean) => void };
}) {
  const [id, fen, movesText, rating, themeText] = puzzle;
  const s = useSettings();
  const locked = useAssistLocked();
  const solution = useMemo(() => movesText.split(' '), [movesText]);
  const solver: Color = useMemo(() => opposite(createPosition('standard', fen).turn), [fen]);
  /** Number of solution moves on the board. */
  const [step, setStep] = useState(initial?.step ?? 0);
  const [wrong, setWrong] = useState<string | null>(initial?.wrong ?? null);
  const [alternative, setAlternative] = useState<string | null>(initial?.alternative ?? null);
  const [status, setStatus] = useState<'solving' | 'solved'>(initial?.status ?? 'solving');
  const [hint, setHint] = useState(initial?.hint ?? false);
  const [mistakes, setMistakes] = useState(initial?.mistakes ?? false);
  const [shownSolution, setShownSolution] = useState(initial?.shownSolution ?? false);
  const [sync, setSync] = useState(0);
  const [flipped, setFlipped] = useState(initial?.flipped ?? false);
  const save = useHandover<Handed>('puzzles', () => ({ puzzle, theme, solve: { step, wrong, alternative, status, hint, mistakes, shownSolution, flipped } }));

  const game = useMemo(() => {
    const g = new Game('standard', fen);
    for (const m of solution.slice(0, step)) g.play(m);
    if (alternative) g.play(alternative);
    if (wrong) g.play(wrong);
    return g;
  }, [step, wrong, alternative]);

  const advance = (to: number) => {
    const g = new Game('standard', fen);
    for (const m of solution.slice(0, to)) g.play(m);
    soundForSan(g.moves.at(-1)!.san);
    setStep(to);
  };

  // The first move belongs to the opponent, and so does every second one after it.
  useEffect(() => {
    if (status !== 'solving' || wrong || step % 2 !== 0) return;
    const timer = setTimeout(() => advance(step + 1), 500);
    return () => clearTimeout(timer);
  }, [step, wrong, status]);

  const record = (success: boolean) =>
    !rush && progress.set(p => {
      if (p.solved.includes(id) || p.failed.includes(id)) return p;
      const expected = 1 / (1 + 10 ** ((rating - p.rating) / 400));
      return {
        rating: Math.max(100, p.rating + 24 * ((success ? 1 : 0) - expected)),
        solved: success ? [...p.solved, id] : p.solved,
        failed: success ? p.failed : [...p.failed, id],
      };
    });

  const finish = () => {
    setStatus('solved');
    record(!mistakes && !shownSolution);
    playSound('end');
    onSolved?.(shownSolution);
    if (rush) setTimeout(() => rush.onResult(true), 400);
  };

  const play = (input: string) => {
    if (status !== 'solving' || wrong || step % 2 === 0) return;
    const move = legalMove(game.pos, input);
    if (!move) return setSync(n => n + 1);
    const expected = legalMove(game.pos, solution[step]!);
    setHint(false);
    if (expected && makeUci(move) === makeUci(expected)) {
      advance(step + 1);
      if (step + 1 >= solution.length) finish();
      return;
    }
    const after = game.pos.clone();
    after.play(move);
    // Any mating move solves a mate puzzle.
    if (after.isCheckmate()) {
      setAlternative(makeUci(move));
      finish();
      return;
    }
    playSound('wrong');
    setMistakes(true);
    record(false);
    setWrong(makeUci(move));
    if (rush) setTimeout(() => rush.onResult(false), 600);
  };

  // The miniplayer has no buttons: a wrong move is taken back and a solved puzzle gives way to the next.
  useEffect(() => {
    if (!inMiniWindow() || (!wrong && status !== 'solved')) return;
    const timer = setTimeout(() => {
      if (status === 'solved') return onNext();
      setWrong(null);
      setSync(n => n + 1);
    }, status === 'solved' ? 1500 : 900);
    return () => clearTimeout(timer);
  }, [wrong, status]);

  const [sheet, setSheet] = useState<Sheet>(null);
  const total = game.moves.length;
  const view = useViewPly(total);
  const shown = useMemo(() => (view.live ? game : Game.replay('standard', fen, game.moves.slice(0, view.ply))), [game, view.ply]);
  useKeys({ ArrowLeft: () => view.select(view.ply - 1), ArrowRight: () => view.select(view.ply + 1) });

  const expected = status === 'solving' && step % 2 === 1 ? solution[step] : undefined;
  const parsed = expected ? parseUci(expected) : undefined;
  const shapes: DrawShape[] = [];
  if (hint && !locked && parsed && !wrong && !isDrop(parsed)) shapes.push({ orig: makeSquare(parsed.from), brush: 'green' });
  if (shownSolution && expected && !wrong) shapes.push(arrow(expected, 'green')!);

  return (
    <div className={`game-layout${s.zen ? ' zen' : ''}`}>
      <div className="board-column">
        <Board
          pos={shown.pos}
          variant="standard"
          orientation={flipped ? opposite(solver) : solver}
          movable={view.live && status === 'solving' && !wrong && step % 2 === 1 ? solver : null}
          lastMove={game.moves[view.ply - 1]?.uci}
          shapes={view.live ? shapes : []}
          syncKey={sync}
          onMove={play}
        />
      </div>
      <PhoneControls sans={game.moves.map(m => m.san)} initialFen={fen} ply={view.ply} onSelect={view.select} sheet={sheet} onSheet={setSheet} label="Puzzle" icon="puzzle">
        {rush ? <b>{rush.status}</b> : status === 'solved' ? (
          <>
            <b className="good">Puzzle solved</b>
            <button className="primary" onClick={onNext}>Next</button>
          </>
        ) : wrong ? (
          <>
            <b className="warn">Not that move</b>
            <button className="primary" onClick={() => { setWrong(null); setSync(n => n + 1); }}>Retry</button>
          </>
        ) : (
          <>
            <b>{solver === 'white' ? 'White' : 'Black'} to play</b>
            {!locked && <button onClick={() => { setHint(true); setMistakes(true); }}><Icon name="bulb" />Hint</button>}
            <button onClick={onNext}>Skip</button>
          </>
        )}
      </PhoneControls>
      <aside className={`side${sheet ? ' open' : ''}`} data-sheet={sheet}>
        <section className="card" data-testid="puzzle">
          <div className="row spread"><strong>Puzzle {id}</strong><span className="badge">rating {rating}</span></div>
          {status === 'solving' && !wrong && <p>Find the best move for <b>{solver}</b>.</p>}
          {wrong && <p className="warn">That is not the move.</p>}
          {status === 'solved' && <p className="good">Solved!</p>}
          {!rush && <div className="row wrap">
            {wrong && <button className="primary" onClick={() => { setWrong(null); setSync(n => n + 1); }}>Try again</button>}
            {status === 'solving' && !locked && <button onClick={() => { setHint(true); setMistakes(true); }}><Icon name="bulb" />Hint</button>}
            {status === 'solving' && !locked && <button onClick={() => { setWrong(null); setShownSolution(true); record(false); }}>Show move</button>}
            {status === 'solving' && shownSolution && expected && !wrong && <button onClick={() => { advance(step + 1); if (step + 1 >= solution.length) finish(); }}>Play it</button>}
            <button className={status === 'solved' ? 'primary' : ''} onClick={onNext}>Next puzzle</button>
            {status === 'solved' && !locked && <button onClick={() => openAnalysis({ variant: 'standard', fen: game.fen })}>Analyse</button>}
            {!onSolved && <MiniButton route="puzzles" before={save} />}
          </div>}
          {status === 'solved' && <p className="muted">Themes: {themeText.split(' ').map(spaced).join(', ')}</p>}
        </section>
        <section className="card in-more">
          <a className="button phone-only" href="#/"><Icon name="home" />Home</a>
          <ViewToggles onFlip={() => { setFlipped(f => !f); setSheet(null); }} />
        </section>
        {filters}
      </aside>
    </div>
  );
}
