import { useEffect, useMemo, useState } from 'react';
import { engineUci, fenOf, Game, legalMove } from '../../../shared/game';
import { Board } from '../components/Board';
import { Icon } from '../components/Icon';
import { PhoneControls, useViewPly, type Sheet } from '../components/PhoneControls';
import { RetryMistakes } from '../components/ReviewPanel';
import { useTabs } from '../components/Tabs';
import { useEngine } from '../engine/engine';
import { useKeepAwake } from '../lib/device';
import { soundForSan } from '../lib/sounds';
import { finishLesson, fixMistake, lessonsDone, myMistakes, type Mistake } from '../lib/training';
import { Solve, usePuzzles, type Puzzle } from './Puzzles';

/** A tactic: what to look for, then a few puzzles that use it. */
const TACTICS = [
  { id: 'mateIn1', name: 'Mate in one', idea: 'Look at every check. One of them leaves the king with no way out.' },
  { id: 'hangingPiece', name: 'Loose pieces', idea: 'A piece nobody defends can simply be taken. Check every enemy piece before you move.' },
  { id: 'fork', name: 'The fork', idea: 'One piece attacks two things at once. Knights and queens do it best.' },
  { id: 'pin', name: 'The pin', idea: 'A piece cannot move when something more valuable stands behind it. Attack it again.' },
  { id: 'skewer', name: 'The skewer', idea: 'The pin turned around: the valuable piece is in front, and must step aside.' },
  { id: 'discoveredAttack', name: 'Discovered attack', idea: 'Move one piece and uncover the line of another, to threaten two things.' },
  { id: 'backRankMate', name: 'Back rank mate', idea: 'A king shut in by its own pawns falls to a rook or queen on the last rank.' },
  { id: 'deflection', name: 'Deflection', idea: 'Drag a defender away from the square it guards.' },
  { id: 'sacrifice', name: 'Sacrifice', idea: 'Give material away when what you get for it is worth more.' },
  { id: 'mateIn2', name: 'Mate in two', idea: 'Find the move that leaves only one kind of reply, then mate.' },
  { id: 'pawnEndgame', name: 'Pawn endings', idea: 'Bring the king forward, and count who gets to the last rank first.' },
  { id: 'rookEndgame', name: 'Rook endings', idea: 'Keep the rook active, and put it behind passed pawns.' },
];
const PER_LESSON = 5;

/** A position to win against the engine at full strength. */
const ENDGAMES = [
  { id: 'queen', name: 'Mate with a queen', fen: '4k3/8/8/8/8/8/8/3QK3 w - - 0 1', goal: 'mate', idea: 'Keep the queen a knight’s move from the king to push it to the edge, then bring your own king.' },
  { id: 'rook', name: 'Mate with a rook', fen: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', goal: 'mate', idea: 'Cut the king off with the rook, and check when the two kings face each other.' },
  { id: 'two-rooks', name: 'Mate with two rooks', fen: '4k3/8/8/8/8/8/8/R3K2R w - - 0 1', goal: 'mate', idea: 'Let the rooks take turns, one rank at a time.' },
  { id: 'two-bishops', name: 'Mate with two bishops', fen: '4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1', goal: 'mate', idea: 'Side by side, the bishops make a wall. Drive the king into a corner.' },
  { id: 'pawn', name: 'King and pawn', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', goal: 'promote', idea: 'Your king goes in front of the pawn. Take the opposition and escort it home.' },
  { id: 'lucena', name: 'The Lucena bridge', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', goal: 'promote', idea: 'Push the other king away, then use your rook on the fourth rank to block the checks.' },
] as const;

type Open = { kind: 'tactic'; id: string } | { kind: 'endgame'; id: string } | { kind: 'mistakes'; items: Mistake[] };

export function Lessons() {
  const [open, setOpen] = useState<Open | null>(null);
  const tabs = useTabs([['tactics', 'Tactics'], ['endgames', 'Endgames'], ['mistakes', 'My mistakes']] as const);
  const done = lessonsDone();
  const mistakes = myMistakes();
  const back = () => setOpen(null);

  if (open?.kind === 'tactic') return <Tactic lesson={TACTICS.find(t => t.id === open.id)!} onLeave={back} />;
  if (open?.kind === 'endgame') return <Endgame drill={ENDGAMES.find(e => e.id === open.id)!} onLeave={back} />;
  if (open?.kind === 'mistakes') return <RetryMistakes items={open.items} onDone={back} onSolved={fixMistake} back="Back to lessons" />;

  const list = (kind: 'tactic' | 'endgame', all: readonly { id: string; name: string; idea: string }[]) => (
    <div className="lesson-list">
      {all.map(l => (
        <button key={l.id} onClick={() => setOpen({ kind, id: l.id })}>
          <b>{l.name}</b>
          <span>{l.idea}</span>
          {done.includes(l.id) && <Icon name="trophy" />}
        </button>
      ))}
    </div>
  );
  return (
    <div className="page wide">
      {tabs.bar}
      <section className={`card${tabs.off('tactics')}`}><h2>Tactics</h2>{list('tactic', TACTICS)}</section>
      <section className={`card${tabs.off('endgames')}`}><h2>Endgames</h2>{list('endgame', ENDGAMES)}</section>
      <section className={`card${tabs.off('mistakes')}`}>
        <h2>Practise your mistakes</h2>
        {mistakes.length ? (
          <>
            <p>{mistakes.length} positions where you went wrong. Find the better move and each one leaves the list.</p>
            <button className="primary" onClick={() => setOpen({ kind: 'mistakes', items: mistakes.slice(0, 10) })}>Practise {Math.min(10, mistakes.length)} now</button>
          </>
        ) : (
          <p className="muted">Nothing yet. When a game review finds your mistakes, they are kept here.</p>
        )}
      </section>
    </div>
  );
}

function Tactic({ lesson, onLeave }: { lesson: (typeof TACTICS)[number]; onLeave: () => void }) {
  const { all, error } = usePuzzles();
  const [index, setIndex] = useState(0);
  const set = useMemo(() => {
    const pool = (all?.filter(p => p[4].split(' ').includes(lesson.id)) ?? []).sort((a, b) => a[3] - b[3]);
    // From the easier half, spread out, easiest first.
    return Array.from({ length: PER_LESSON }, (_, i) => pool[Math.floor((i * pool.length) / (PER_LESSON * 2))]).filter(Boolean) as Puzzle[];
  }, [all]);
  if (!set.length) return <div className="page">{error ? <p className="warn">{error}</p> : <p>Loading…</p>}</div>;
  const last = index === set.length - 1;
  return (
    <Solve
      key={index}
      puzzle={set[index]!}
      theme=""
      onNext={() => (last ? onLeave() : setIndex(index + 1))}
      onSolved={() => last && finishLesson(lesson.id)}
      filters={
        <section className="card">
          <h3>{lesson.name} · {index + 1} of {set.length}</h3>
          <p>{lesson.idea}</p>
          <button onClick={onLeave}>Back to lessons</button>
        </section>
      }
    />
  );
}

function Endgame({ drill, onLeave }: { drill: (typeof ENDGAMES)[number]; onLeave: () => void }) {
  const [game, setGame] = useState(() => new Game('standard', drill.fen));
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState<Sheet>(null);
  const engine = useEngine(true);
  const result = game.autoResult();
  // A queen or rook that is still there after the reply has made it.
  const promoted = drill.goal === 'promote' && game.moves.some((m, i) => i % 2 === 0 && m.uci.length === 5) && game.turn === 'white';
  const won = result?.winner === 'white' || (promoted && !result);
  const lost = !!result && !won;
  const over = won || lost;
  useKeepAwake(!over);
  const view = useViewPly(game.moves.length);
  const shown = view.live ? game : Game.replay('standard', drill.fen, game.moves.slice(0, view.ply));

  useEffect(() => {
    if (won) finishLesson(drill.id);
  }, [won]);

  const move = (input: string) => {
    const record = game.play(input);
    if (record) soundForSan(record.san);
    setVersion(v => v + 1);
  };

  useEffect(() => {
    if (over || game.turn !== 'black' || !engine) return;
    let cancelled = false;
    const replay = new Game('standard', drill.fen);
    const moves = game.moves.map(m => {
      const uci = engineUci(replay.pos, legalMove(replay.pos, m.uci)!, false);
      replay.play(m.uci);
      return uci;
    });
    engine
      .analyse({ fen: drill.fen, moves, movetime: 500 })
      .then(found => !cancelled && found?.bestmove && move(found.bestmove))
      .catch(e => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      engine.stop();
    };
  }, [engine, version, game]);

  const restart = () => {
    engine?.stop();
    setGame(new Game('standard', drill.fen));
    setVersion(v => v + 1);
  };
  const status = won ? 'You did it!' : lost ? 'Drawn or lost. Try again.' : drill.goal === 'mate' ? 'White: give mate' : 'White: get the pawn through';

  return (
    <div className="game-layout">
      <div className="board-column">
        <Board pos={shown.pos} variant="standard" orientation="white" movable={view.live && !over && game.turn === 'white' ? 'white' : null} lastMove={game.moves[view.ply - 1]?.uci} syncKey={`${fenOf(shown.pos)}:${version}`} onMove={move} />
      </div>
      <PhoneControls sans={game.moves.map(m => m.san)} initialFen={drill.fen} ply={view.ply} onSelect={view.select} sheet={sheet} onSheet={setSheet} label="Lesson" icon="bulb">
        <b>{status}</b>
        <button onClick={restart}>Restart</button>
      </PhoneControls>
      <aside className={`side${sheet ? ' open' : ''}`} data-sheet={sheet}>
        <section className="card" data-testid="endgame">
          <h3>{drill.name}</h3>
          <p>{drill.idea}</p>
          <p className={won ? 'good' : lost ? 'warn' : 'muted'}>{status}</p>
          {!engine && <p className="warn">The engine is off while a live game is running.</p>}
          {error && <p className="warn">{error}</p>}
          <div className="row wrap">
            <button className={over ? 'primary' : ''} onClick={restart}>Restart</button>
            <button onClick={onLeave}>Back to lessons</button>
          </div>
        </section>
        <section className="card in-more">
          <a className="button phone-only" href="#/"><Icon name="home" />Home</a>
        </section>
      </aside>
    </div>
  );
}
