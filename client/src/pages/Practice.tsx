import { useKeepAwake } from '../lib/device';
import { PhoneControls, useViewPly, type Sheet } from '../components/PhoneControls';
import { Icon } from '../components/Icon';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Color } from 'chessops/types';
import { opposite } from 'chessops/util';
import { useEffect, useMemo, useRef, useState } from 'react';
import { engineUci, Game, legalMove, resultText } from '../../../shared/game';
import { gameToPgn } from '../../../shared/pgn';
import { buildGraph, linesOf, nextBookMoves, pickMove, type Book, type BookMove, type Opening, type OpeningGraph } from '../../../shared/practice';
import { initialFen } from '../../../shared/variants';
import { Board, lastMoveSquares } from '../components/Board';
import { ViewToggles } from '../components/Common';
import { MoveList } from '../components/MoveList';
import { ResultBanner } from '../components/ResultBanner';
import { useEngine } from '../engine/engine';
import { useAssistLocked } from '../lib/api';
import { openAnalysis } from '../lib/handoff';
import { forgetHandover, inMiniWindow, MiniButton, useHandover, useResumed } from '../lib/mini';
import { loadOpenings, openingOf } from '../lib/openings';
import { useSettings } from '../lib/settings';
import { playSound, soundForSan } from '../lib/sounds';
import { readLocal, writeLocal } from '../lib/store';
import { useKeys } from '../lib/ui';

const POPULAR = ['Italian Game', 'Ruy Lopez', 'Sicilian Defense', 'French Defense', 'Caro-Kann Defense', "Queen's Gambit", "King's Indian Defense", 'London System', 'English Opening', 'Scandinavian Defense'];
const FORM_KEY = 'lanchess:practice-form';
const SCORE_KEY = 'lanchess:practice';

interface Drill {
  name: string;
  color: Color;
  variations: boolean;
  hints: boolean;
  skill: number;
}

type Scores = Record<string, { tries: number; clean: number }>;
interface Loaded { book: Book; graph: OpeningGraph }

/** A drill in progress, as handed to or from the miniplayer. */
interface DrillState {
  moves: string[];
  free: boolean;
  wrong: { san: string; expected: BookMove[] } | null;
  mistakes: number;
  flipped: boolean;
  counted: boolean;
}

interface Handed {
  drill: Drill;
  state: DrillState;
}

let cache: Loaded | null = null;

export function Practice() {
  const locked = useAssistLocked();
  const resumed = useResumed<Handed>('practice');
  const [handed, setHanded] = useState(resumed);
  const [data, setData] = useState(cache);
  const [form, setForm] = useState<Drill>(() => resumed?.drill ?? readLocal(FORM_KEY, { name: 'Italian Game', color: 'white', variations: true, hints: false, skill: 5 }));
  const [search, setSearch] = useState('');
  const [drill, setDrill] = useState<number | null>(resumed ? 0 : null);
  const patch = (p: Partial<Drill>) => setForm(f => ({ ...f, ...p }));

  useEffect(() => {
    if (data || locked) return;
    let left = false;
    void loadOpenings().then(book => {
      // Building the lines takes a moment; let the page paint first.
      if (book && !left) setTimeout(() => setData((cache = { book, graph: buildGraph(book) })), 30);
    });
    return () => void (left = true);
  }, [locked]);

  const matches = useMemo(() => {
    if (!data) return [];
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const found = words.length
      ? data.graph.openings.filter(o => words.every(w => `${o.eco} ${o.name}`.toLowerCase().includes(w)))
      : POPULAR.map(n => data.graph.openings.find(o => o.name === n)).filter((o): o is Opening => !!o);
    return found.slice(0, 60);
  }, [data, search]);

  if (locked) {
    return <div className="page"><div className="card"><h2>Practice is paused</h2><p>Opening books and the engine are off while a live game is running.</p></div></div>;
  }
  if (!data) return <div className="page"><div className="card"><h2>Opening practice</h2><p className="muted">Preparing the opening lines…</p></div></div>;
  if (drill !== null) {
    const move = (to: number | null) => {
      setHanded(null);
      if (to === null) forgetHandover('practice');
      setDrill(to);
    };
    return <DrillBoard key={drill} data={data} drill={form} initial={handed?.state} onAgain={() => move(drill + 1)} onLeave={() => move(null)} />;
  }

  const scores = readLocal<Scores>(SCORE_KEY, {});
  const chosen = data.graph.openings.find(o => o.name === form.name);
  return (
    <div className="page">
      <form className="card" onSubmit={e => { e.preventDefault(); writeLocal(FORM_KEY, form); setDrill(0); }}>
        <h2>Opening practice</h2>
        <p className="muted">Play the book moves of an opening against Stockfish. You are warned as soon as you leave the line.</p>
        <label>
          Find an opening
          <input value={search} placeholder="Name or ECO code, for example: sicilian najdorf" onChange={e => setSearch(e.target.value)} />
        </label>
        <div className="opening-list" role="listbox" aria-label="Openings">
          {matches.map(o => (
            <button type="button" role="option" aria-selected={o.name === form.name} className={o.name === form.name ? 'active' : ''} key={o.name} onClick={() => patch({ name: o.name })}>
              <span className="badge">{o.eco}</span> {o.name}
              {scores[o.name] && <span className="muted score">{scores[o.name]!.clean}/{scores[o.name]!.tries} clean</span>}
            </button>
          ))}
          {!matches.length && <p className="muted">No opening matches.</p>}
        </div>
        <p>Chosen: <b>{chosen ? `${chosen.eco} ${chosen.name}` : 'nothing yet'}</b></p>
        <label>
          I play
          <select value={form.color} onChange={e => patch({ color: e.target.value as Color })}>
            <option value="white">White</option>
            <option value="black">Black</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={form.variations} onChange={e => patch({ variations: e.target.checked })} /> Include its variations (the opponent varies)</label>
        <label className="check"><input type="checkbox" checked={form.hints} onChange={e => patch({ hints: e.target.checked })} /> Show the book move as an arrow</label>
        <label>
          Stockfish level after the line: {form.skill}
          <input type="range" min={0} max={20} value={form.skill} onChange={e => patch({ skill: Number(e.target.value) })} />
        </label>
        <button className="primary" disabled={!chosen}>Start drill</button>
      </form>
    </div>
  );
}

function DrillBoard({ data, drill, initial, onAgain, onLeave }: { data: Loaded; drill: Drill; initial?: DrillState; onAgain: () => void; onLeave: () => void }) {
  const s = useSettings();
  const engine = useEngine(true);
  const lines = useMemo(() => linesOf(data.graph, drill.name, drill.variations), []);
  const start = initialFen('standard');
  const [game] = useState(() => {
    const g = new Game('standard', start);
    for (const m of initial?.moves ?? []) g.play(m);
    return g;
  });
  const [version, setVersion] = useState(0);
  const [free, setFree] = useState(initial?.free ?? false);
  const [wrong, setWrong] = useState<DrillState['wrong']>(initial?.wrong ?? null);
  const [mistakes, setMistakes] = useState(initial?.mistakes ?? 0);
  const [reveal, setReveal] = useState(false);
  const [flipped, setFlipped] = useState(initial?.flipped ?? false);
  const [error, setError] = useState('');
  const counted = useRef(initial?.counted ?? false);
  const bump = () => setVersion(v => v + 1);

  const save = useHandover<Handed>('practice', () => ({
    drill,
    state: { moves: game.moves.map(m => m.uci), free, wrong, mistakes, flipped, counted: counted.current },
  }));

  const result = game.autoResult();
  useKeepAwake(!result);
  const book = free ? [] : nextBookMoves(data.graph, lines, game.fen, data.book);
  const completed = !free && !wrong && book.length === 0;
  const inBook = !free && !completed;
  const myTurn = game.turn === drill.color;

  const count = (clean: boolean) => {
    if (counted.current) return;
    counted.current = true;
    const scores = readLocal<Scores>(SCORE_KEY, {});
    const entry = scores[drill.name] ?? { tries: 0, clean: 0 };
    writeLocal(SCORE_KEY, { ...scores, [drill.name]: { tries: entry.tries + 1, clean: entry.clean + (clean ? 1 : 0) } });
  };

  useEffect(() => {
    if (completed && !result) {
      count(mistakes === 0);
      playSound('start');
    }
  }, [completed]);

  const play = (input: string) => {
    if (wrong || result) return;
    const expected = book;
    const record = game.play(input);
    if (!record) return bump();
    setReveal(false);
    soundForSan(record.san);
    if (inBook && !expected.some(m => m.uci === record.uci)) {
      playSound('wrong');
      setWrong({ san: record.san, expected });
      setMistakes(n => n + 1);
      count(false);
    }
    bump();
  };

  const retry = () => {
    game.undo(1);
    setWrong(null);
    setReveal(true);
    bump();
  };

  // The opponent: from the book while the line lasts, afterwards from Stockfish.
  useEffect(() => {
    if (myTurn || wrong || result) return;
    let cancelled = false;
    const reply = (uci: string) => {
      if (cancelled) return;
      const record = game.play(uci);
      if (!record) return;
      soundForSan(record.san);
      bump();
    };
    if (inBook) {
      const move = pickMove(book, Math.random())!;
      const timer = setTimeout(() => reply(move.uci), 450);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }
    if (!engine) return;
    const replay = new Game('standard', start);
    const moves = game.moves.map(m => {
      const uci = engineUci(replay.pos, legalMove(replay.pos, m.uci)!, false);
      replay.play(m.uci);
      return uci;
    });
    engine
      .analyse({ fen: start, moves, movetime: 600, options: { 'Skill Level': drill.skill, UCI_LimitStrength: false } })
      .then(found => found?.bestmove && reply(found.bestmove))
      .catch(e => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      engine.stop();
    };
  }, [engine, version, !!wrong, free]);

  // The miniplayer has no buttons: leaving the line takes the move back and shows the book move.
  useEffect(() => {
    if (!inMiniWindow() || !wrong) return;
    const timer = setTimeout(retry, 1200);
    return () => clearTimeout(timer);
  }, [wrong]);

  const takeback = () => {
    const n = myTurn ? 2 : 1;
    if (game.moves.length < n) return;
    engine?.stop();
    game.undo(n);
    setWrong(null);
    bump();
  };

  const orientation: Color = flipped ? opposite(drill.color) : drill.color;
  useKeys({ f: () => setFlipped(f => !f) });
  const arrows: DrawShape[] = [];
  if (inBook && myTurn && !wrong && (drill.hints || reveal) && book[0]) {
    const squares = lastMoveSquares(book[0].uci)!;
    arrows.push({ orig: squares[0]!, dest: squares[1], brush: 'green' });
  }
  const name = openingOf(data.book, [start, ...game.moves.map(m => m.fen)]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const total = game.moves.length;
  const view = useViewPly(total);
  const shown = view.live ? game : Game.replay('standard', start, game.moves.slice(0, view.ply));
  const pgn = () => gameToPgn('standard', start, game.moves, { white: '?', black: '?', result, event: `Opening practice: ${drill.name}` });

  return (
    <div className={`game-layout${s.zen ? ' zen' : ''}`}>
      <div className="board-column">
        <Board
          pos={shown.pos}
          variant="standard"
          orientation={orientation}
          movable={view.live && !wrong && !result && myTurn ? drill.color : null}
          lastMove={game.moves[view.ply - 1]?.uci}
          shapes={view.live ? arrows : []}
          banner={result && <ResultBanner result={result} me={drill.color} names={{ white: 'White', black: 'Black' }} />}
          syncKey={version}
          onMove={play}
        />
      </div>
      <PhoneControls sans={game.moves.map(m => m.san)} initialFen={start} ply={view.ply} onSelect={view.select} sheet={sheet} onSheet={setSheet} label="Drill" icon="book">
        {wrong ? (
          <>
            <b className="warn">Off the line: {wrong.san}</b>
            <button className="primary" onClick={retry}>Retry</button>
          </>
        ) : result ? (
          <>
            <b>{resultText(result)}</b>
            <button className="primary" onClick={onAgain}>Again</button>
          </>
        ) : completed ? (
          <b className="good">Opening complete, play on</b>
        ) : (
          <>
            <b>{myTurn ? 'Your move' : 'Opponent is moving'}</b>
            {inBook && myTurn && <button onClick={() => { setReveal(true); setMistakes(n => n + 1); }}><Icon name="bulb" />Show</button>}
          </>
        )}
      </PhoneControls>
      <aside className={`side${sheet ? ' open' : ''}`} data-sheet={sheet}>
        <section className="card" data-testid="drill">
          <strong>Practising: {drill.name}</strong>
          {name && <p className="opening">{name}</p>}
          {inBook && !wrong && !result && <p>{myTurn ? 'Your move. Stay in the line.' : 'The opponent is moving…'}</p>}
          {wrong && (
            <div className="offer" role="alert">
              <span><b>You left the line.</b> {wrong.san} is not a book move here. Expected: {wrong.expected.slice(0, 4).map(m => m.san).join(', ')}.</span>
              <button className="primary" onClick={retry}>Try again</button>
              <button onClick={() => { setWrong(null); setFree(true); }}>Play on anyway</button>
            </div>
          )}
          {completed && <p className="good">Line complete{mistakes ? ` with ${mistakes} slip${mistakes === 1 ? '' : 's'}` : ' without a mistake'}. Now play it out against Stockfish.</p>}
          {free && <p className="muted">Out of the book: playing against Stockfish.</p>}
          {result && <p className="result">{resultText(result)}</p>}
          {error && <p className="warn">{error}</p>}
          <div className="row wrap">
            {inBook && !wrong && myTurn && <button onClick={() => { setReveal(true); setMistakes(n => n + 1); }}><Icon name="bulb" />Show the move</button>}
            <button disabled={game.moves.length < (myTurn ? 2 : 1)} onClick={takeback}><Icon name="undo" />Takeback</button>
            <button className={completed ? 'primary' : ''} onClick={onAgain}>Restart drill</button>
            <button onClick={onLeave}>Choose opening</button>
          </div>
        </section>
        <section className="card in-more">
          <a className="button phone-only" href="#/"><Icon name="home" />Home</a>
          <MoveList sans={game.moves.map(m => m.san)} initialFen={start} ply={view.ply} onSelect={view.select} />
          <ViewToggles onFlip={() => { setFlipped(f => !f); setSheet(null); }} />
          <MiniButton route="practice" before={save} />
          {game.moves.length > 0 && <button onClick={() => openAnalysis({ pgn: pgn() })}>Analyse this position</button>}
        </section>
      </aside>
    </div>
  );
}
