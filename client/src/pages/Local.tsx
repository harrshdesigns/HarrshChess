import { Icon } from '../components/Icon';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Color } from 'chessops/types';
import { opposite } from 'chessops/util';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  completeMove, delayLeft, describeTimeControl, isFlagged, newClock, remainingAt, startTurn, stopClock, timed,
  type ClockState, type TimeControl,
} from '../../../shared/clock';
import { engineUci, Game, legalMove, resultTag, resultText, type GameResult } from '../../../shared/game';
import { gameToPgn } from '../../../shared/pgn';
import { createPosition, initialFen, supportsEngine, VARIANTS } from '../../../shared/variants';
import { Board, lastMoveSquares } from '../components/Board';
import { ConfirmButton, ExportButtons, ViewToggles } from '../components/Common';
import { MoveList } from '../components/MoveList';
import { PlayerBar, type ClockView } from '../components/PlayerBar';
import { ResultBanner } from '../components/ResultBanner';
import { chess960Number, NameInput, PositionFields, TimeControlPicker, type PositionChoice } from '../components/Setup';
import { useEngine } from '../engine/engine';
import { api, useAssistLocked } from '../lib/api';
import { openAnalysis } from '../lib/handoff';
import { inMiniWindow, MiniButton, miniWindow, takeReturned } from '../lib/mini';
import { clearOngoing, loadOngoing, restartClock, saveOngoing, type Ongoing } from '../lib/ongoing';
import { useOpening } from '../lib/openings';
import { setSetting, useSettings } from '../lib/settings';
import { readLocal, writeLocal } from '../lib/store';
import { playSound, soundForSan } from '../lib/sounds';
import { plural, useKeys } from '../lib/ui';

interface Config {
  position: PositionChoice;
  timeControl: TimeControl;
  white: string;
  black: string;
  rated: boolean;
  color: Color | 'random';
  skill: number;
  limitElo: boolean;
  elo: number;
  thinkSeconds: number;
}

interface Started extends Config {
  fen: string;
  human: Color | null;
}

export function Local({ computer, startPosition }: { computer: boolean; startPosition?: PositionChoice }) {
  const s = useSettings();
  const locked = useAssistLocked();
  const [config, setConfig] = useState<Config>(() => {
    const saved = readLocal<Config>(`lanchess:local-form:${computer}`, {
      position: { variant: 'standard', startFen: '', chess960: '' },
      timeControl: computer ? { type: 'unlimited' } : timed(10, 5),
      white: 'White', black: 'Black', rated: false, color: 'white', skill: 5, limitElo: false, elo: 1600, thinkSeconds: 1,
    });
    return { ...saved, position: startPosition ?? { ...saved.position, startFen: '' } };
  });
  const route = computer ? 'computer' : 'local';
  const [saved, setSaved] = useState(() => loadOngoing<Playing>(computer));
  // The miniplayer, and the main window after it closes, carry straight on with the saved game.
  const [resumeNow] = useState(() => inMiniWindow() || takeReturned(route));
  const [game, setGame] = useState<Playing | null>(() => (resumeNow ? saved?.setup ?? null : null));
  const [resume, setResume] = useState(() => (resumeNow ? saved : null));
  const [error, setError] = useState('');
  const patch = (p: Partial<Config>) => setConfig(c => ({ ...c, ...p }));

  if (computer && locked && !game) {
    return <div className="page"><div className="card"><h2>Engine disabled</h2><p>A live game is in progress. Playing Stockfish is available again when it ends.</p></div></div>;
  }

  const start = (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    try {
      const fen = config.position.startFen.trim() || initialFen(config.position.variant, chess960Number(config.position));
      if (createPosition(config.position.variant, fen).isEnd()) throw new Error('That position is already finished');
      writeLocal(`lanchess:local-form:${computer}`, config);
      const human = computer ? (config.color === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : config.color) : null;
      clearOngoing(computer);
      setResume(null);
      setGame({ ...config, fen, human, id: Date.now() });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const leave = () => {
    clearOngoing(computer);
    setSaved(null);
    setResume(null);
    setGame(null);
  };

  if (game) return <LocalGame key={game.id} setup={game} resume={resume?.setup.id === game.id ? resume : null} onNew={leave} onRematch={() => {
    const swapped = game.human ? opposite(game.human) : null;
    const fen = game.position.startFen.trim() || initialFen(game.position.variant, chess960Number(game.position));
    setResume(null);
    setGame({ ...game, id: Date.now(), fen, human: swapped, white: game.black, black: game.white });
  }} />;

  return (
    <div className="page">
      {saved && (
        <section className="card narrow" data-testid="resume">
          <h2>Unfinished game</h2>
          <p className="muted">
            {VARIANTS[saved.setup.position.variant].name} · {describeTimeControl(saved.setup.timeControl)} · {plural(Math.ceil(saved.moves.length / 2), 'move')}
          </p>
          <div className="row">
            <button className="primary" onClick={() => { setResume(saved); setGame(saved.setup); }}>Resume</button>
            <ConfirmButton onConfirm={leave}>Discard</ConfirmButton>
          </div>
        </section>
      )}
      <form className="card narrow" onSubmit={start}>
        <h2>{computer ? 'Play against Stockfish' : 'Pass and play'}</h2>
        <PositionFields value={config.position} onChange={position => patch({ position })} only={computer ? supportsEngine : undefined} />
        <TimeControlPicker value={config.timeControl} onChange={timeControl => patch({ timeControl })} />
        {computer ? (
          <>
            <NameInput value={s.name} onChange={v => setSetting('name', v)} />
            <label>
              I play
              <select value={config.color} onChange={e => patch({ color: e.target.value as Config['color'] })}>
                <option value="white">White</option>
                <option value="black">Black</option>
                <option value="random">Random</option>
              </select>
            </label>
            <label>
              Skill level: {config.skill}
              <input type="range" min={0} max={20} value={config.skill} disabled={config.limitElo} onChange={e => patch({ skill: Number(e.target.value) })} />
            </label>
            <label className="check"><input type="checkbox" checked={config.limitElo} onChange={e => patch({ limitElo: e.target.checked })} /> Limit by Elo instead</label>
            {config.limitElo && (
              <label>
                Engine Elo: {config.elo}
                <input type="range" min={1320} max={3190} step={10} value={config.elo} onChange={e => patch({ elo: Number(e.target.value) })} />
              </label>
            )}
            <label>
              Engine thinking time (seconds)
              <input type="number" min={0.1} max={60} step={0.1} value={config.thinkSeconds} onChange={e => patch({ thinkSeconds: Math.max(0.1, Math.min(60, Number(e.target.value) || 1)) })} />
            </label>
          </>
        ) : (
          <>
            <NameInput label="White" value={config.white} onChange={white => patch({ white })} />
            <NameInput label="Black" value={config.black} onChange={black => patch({ black })} />
            <label className="check"><input type="checkbox" checked={config.rated} onChange={e => patch({ rated: e.target.checked })} /> Rated (updates local Elo)</label>
            <label className="check"><input type="checkbox" checked={s.autoFlip} onChange={e => setSetting('autoFlip', e.target.checked)} /> Flip the board after every move</label>
          </>
        )}
        {error && <p className="warn" role="alert">{error}</p>}
        <button className="primary">Start game</button>
      </form>
    </div>
  );
}

function LocalGame({ setup, resume, onNew, onRematch }: { setup: Playing; resume: Ongoing<Playing> | null; onNew: () => void; onRematch: () => void }) {
  const s = useSettings();
  const locked = useAssistLocked();
  const variant = setup.position.variant;
  const tc = setup.timeControl;
  const { human } = setup;
  const engine = useEngine(!!human);
  const [game] = useState(() => Game.replay(variant, setup.fen, resume?.moves ?? []));
  const [clock] = useState<ClockState | null>(() => (resume?.clock ? restartClock(resume.clock) : newClock(tc)));
  const history = useRef<ClockState['remaining'][]>(resume ? [...resume.history] : []);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<GameResult | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [hint, setHint] = useState<DrawShape[]>([]);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState('');
  const bump = () => setVersion(v => v + 1);

  const white = human ? (human === 'white' ? s.name || 'Player' : engineName(setup)) : setup.white || 'White';
  const black = human ? (human === 'black' ? s.name || 'Player' : engineName(setup)) : setup.black || 'Black';
  const names = { white, black };
  const total = game.moves.length;
  const ply = viewPly === null ? total : Math.min(viewPly, total);
  const live = ply === total;
  const shown = useMemo(() => (live ? game : Game.replay(variant, setup.fen, game.moves.slice(0, ply))), [ply, version]);

  const pgn = () => gameToPgn(variant, setup.fen, game.moves, { ...names, result, timeControl: tc, event: human ? 'Game against Stockfish' : 'Pass and play' });

  const over = useRef(false);
  /** `moving`: the game is going to or from the miniplayer, so keep it even before the first move. */
  const keep = (moving = inMiniWindow()) => {
    if (over.current) return;
    if (!game.moves.length && !moving) return clearOngoing(!!human);
    saveOngoing<Playing>(!!human, { setup, moves: game.moves.map(m => ({ uci: m.uci, clock: m.clock })), clock, history: history.current });
  };
  const keepRef = useRef(keep);
  keepRef.current = keep;
  useEffect(() => keepRef.current(), [version]);
  useEffect(() => {
    const onHide = () => keepRef.current();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      // Leaving the page keeps the game, unless it moved to the miniplayer (which now owns it).
      if (miniWindow.get()?.route !== (human ? 'computer' : 'local')) keepRef.current();
    };
  }, []);

  const finish = (r: GameResult) => {
    if (clock) stopClock(clock, tc, Date.now());
    setResult(r);
    over.current = true;
    clearOngoing(!!human);
    setThinking(false);
    engine?.stop();
    playSound('end');
    if (game.moves.length && r.reason !== 'aborted') {
      const text = gameToPgn(variant, setup.fen, game.moves, { ...names, result: r, timeControl: tc, event: human ? 'Game against Stockfish' : 'Pass and play' });
      api.keepGame(text, human ? 'computer' : 'local', !human && setup.rated).catch(e => setError(`Could not save: ${e.message}`));
    }
    bump();
  };

  const play = (input: string) => {
    if (result) return;
    const now = Date.now();
    const mover = game.turn;
    if (clock && isFlagged(clock, tc, now)) return finish(game.flagResult(clock.running!));
    const before = clock ? { ...clock.remaining } : null;
    const record = game.play(input);
    if (!record) return bump();
    if (clock) {
      history.current[total] = before!;
      completeMove(clock, tc, mover, now);
      stopClock(clock, tc, now);
      record.clock = clock.remaining[mover];
    }
    setViewPly(null);
    setHint([]);
    soundForSan(record.san);
    const auto = game.autoResult();
    if (auto) return finish(auto);
    if (clock && game.moves.length >= 2) startTurn(clock, game.turn, now);
    bump();
  };

  useEffect(() => {
    if (!clock || result) return;
    const timer = setInterval(() => {
      if (isFlagged(clock, tc, Date.now())) finish(game.flagResult(clock.running!));
    }, 100);
    return () => clearInterval(timer);
  });

  // The computer's turn.
  const playRef = useRef(play);
  playRef.current = play;
  useEffect(() => {
    if (!human || !engine || result || game.turn === human) return;
    let cancelled = false;
    setThinking(true);
    const chess960 = variant === 'chess960';
    const replay = new Game(variant, setup.fen);
    const moves = game.moves.map(m => {
      const uci = engineUci(replay.pos, legalMove(replay.pos, m.uci)!, chess960);
      replay.play(m.uci);
      return uci;
    });
    let movetime = setup.thinkSeconds * 1000;
    if (clock) movetime = Math.max(50, Math.min(movetime, remainingAt(clock, tc, game.turn, Date.now()) / 25));
    const started = Date.now();
    engine
      .analyse({
        fen: setup.fen, moves, chess960, movetime: Math.round(movetime),
        options: { 'Skill Level': setup.limitElo ? 20 : setup.skill, UCI_LimitStrength: setup.limitElo, UCI_Elo: setup.elo },
      })
      .then(async found => {
        // A short pause so instant replies are still visible.
        await new Promise(r => setTimeout(r, Math.max(0, 250 - (Date.now() - started))));
        if (cancelled || !found?.bestmove) return;
        setThinking(false);
        playRef.current(found.bestmove);
      })
      .catch(e => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      setThinking(false);
      engine.stop();
    };
  }, [engine, version, !!result]);

  const askHint = async () => {
    if (!engine) return;
    const found = await engine
      .analyse({ fen: game.fen, depth: 14, chess960: variant === 'chess960', options: { 'Skill Level': 20, UCI_LimitStrength: false } })
      .catch(() => null);
    const move = found?.bestmove ? legalMove(game.pos, found.bestmove) : undefined;
    if (!move) return;
    const squares = lastMoveSquares(found!.bestmove!)!;
    setHint([{ orig: squares[0]!, dest: squares[1], brush: 'paleBlue' }]);
  };

  const takeback = () => {
    const count = human ? (game.turn === human ? 2 : 1) : 1;
    if (game.moves.length < count) return;
    engine?.stop();
    game.undo(count);
    if (clock) {
      stopClock(clock, tc, Date.now());
      const saved = history.current[game.moves.length];
      if (saved) clock.remaining = { ...saved };
      if (game.moves.length >= 2) startTurn(clock, game.turn, Date.now());
    }
    setHint([]);
    setViewPly(null);
    bump();
  };

  const orientation: Color = (() => {
    const base: Color = human ?? (s.autoFlip && !result ? game.turn : 'white');
    return flipped ? opposite(base) : base;
  })();
  const select = (n: number) => setViewPly(n >= total ? null : Math.max(0, n));
  useKeys({
    ArrowLeft: () => select(ply - 1),
    ArrowRight: () => select(ply + 1),
    ArrowUp: () => select(0),
    ArrowDown: () => select(total),
    f: () => setFlipped(f => !f),
  });
  const opening = useOpening([setup.fen, ...game.moves.slice(0, ply).map(m => m.fen)], variant === 'standard');

  const clockFor = (c: Color): ClockView | null => {
    if (!clock) return null;
    const now = Date.now();
    const running = clock.running === c;
    return { ms: remainingAt(clock, tc, c, now), running, delay: running ? delayLeft(clock, tc, now) : 0, hold: null, at: performance.now() };
  };
  const mayMove = !result && live && (!human || game.turn === human);
  const bar = (c: Color) => <PlayerBar color={c} name={names[c]} pos={shown.pos} initialFen={setup.fen} clock={clockFor(c)} warn={!human || c === human} />;
  const claim = !result && game.claimable();

  return (
    <div className={`game-layout${s.zen ? ' zen' : ''}`}>
      <div className="board-column">
        {bar(opposite(orientation))}
        <Board
          pos={shown.pos}
          variant={variant}
          orientation={orientation}
          movable={mayMove ? human ?? 'both' : human && !result && live ? human : null}
          premoveFor={human && !result && live ? human : null}
          lastMove={game.moves[ply - 1]?.uci}
          shapes={live ? hint : []}
          banner={result && <ResultBanner result={result} me={human} names={names} />}
          confirmable
          syncKey={version}
          onMove={play}
        />
        {bar(orientation)}
      </div>
      <aside className="side">
        <section className="card">
          <strong>{VARIANTS[variant].name} · {human ? engineName(setup) : 'Pass and play'}</strong>
          {result && <p className="result" data-testid="result">{resultText(result)} ({resultTag(result)})</p>}
          {thinking && <p className="muted">Stockfish is thinking…</p>}
          {human && locked && <p className="warn">Paused: the engine is disabled while a live game is running.</p>}
          {opening && <p className="opening">{opening}</p>}
          {error && <p className="warn">{error}</p>}
          <div className="row wrap">
            {!result && (
              <>
                {total < 2 && <ConfirmButton onConfirm={() => finish({ winner: null, reason: 'aborted' })}>Abort</ConfirmButton>}
                <ConfirmButton onConfirm={() => finish({ winner: opposite(human ?? game.turn), reason: 'resign' })}>
                  <Icon name="flag" />{human ? 'Resign' : `${game.turn === 'white' ? 'White' : 'Black'} resigns`}
                </ConfirmButton>
                {!human && <ConfirmButton onConfirm={() => finish({ winner: null, reason: 'agreement' })}>Agree draw</ConfirmButton>}
                {claim && (!human || game.turn === human) && (
                  <button className="primary" onClick={() => finish({ winner: null, reason: claim })}>Claim draw</button>
                )}
                <button disabled={total < (human && game.turn === human ? 2 : 1)} onClick={takeback}><Icon name="undo" />Takeback</button>
                {human && !locked && <button disabled={!engine || game.turn !== human} onClick={() => void askHint()}><Icon name="bulb" />Hint</button>}
                {!human && clock && <button onClick={() => { clock.remaining[opposite(game.turn)] += 15_000; bump(); }}>+15s opponent</button>}
              </>
            )}
            {result && (
              <>
                <button className="primary" onClick={onRematch}>Rematch (swap colours)</button>
                {!locked && <button onClick={() => openAnalysis({ pgn: pgn() })}>Analyse this game</button>}
              </>
            )}
            <ConfirmButton onConfirm={() => { over.current = true; onNew(); }}>New game</ConfirmButton>
          </div>
        </section>
        <section className="card">
          <MoveList sans={game.moves.map(m => m.san)} initialFen={setup.fen} ply={ply} onSelect={select} />
          <ViewToggles onFlip={() => setFlipped(f => !f)} />
          {!result && <MiniButton route={human ? 'computer' : 'local'} before={() => keep(true)} />}
          <ExportButtons pos={shown.pos} orientation={orientation} lastMove={game.moves[ply - 1]?.uci} pgn={pgn} />
        </section>
      </aside>
    </div>
  );
}

type Playing = Started & { id: number };

const engineName = (c: Config) => (c.limitElo ? `Stockfish (Elo ${c.elo})` : `Stockfish (level ${c.skill})`);
