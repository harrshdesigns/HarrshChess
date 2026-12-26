import { rememberMistakes } from '../lib/training';
import { PhoneControls, type Sheet } from '../components/PhoneControls';
import { Icon } from '../components/Icon';
import type { DrawShape } from '@lichess-org/chessground/draw';
import { Node } from 'chessops/pgn';
import type { Color } from 'chessops/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fenOf, Game } from '../../../shared/game';
import { addMove, importPgn, mainline, makeHeaders, readComments, treeToPgn, type MoveData, type ParsedGame, type Tree, type TreeNode } from '../../../shared/pgn';
import { createPosition, initialFen, supportsEngine, VARIANTS, type VariantId } from '../../../shared/variants';
import { Board, lastMoveSquares } from '../components/Board';
import { ConfirmButton, ExportButtons, ViewToggles } from '../components/Common';
import { arrow, EvalBar, useLiveAnalysis } from '../components/EnginePanel';
import { RetryMistakes, ReviewPanel, useReview } from '../components/ReviewPanel';
import { VariantSelect } from '../components/Setup';
import { VariationTree } from '../components/VariationTree';
import { api, useAssistLocked } from '../lib/api';
import { clearHandoff, takeAnalysisRequest } from '../lib/handoff';
import { MiniButton, useHandover, useResumed } from '../lib/mini';
import { useOpening } from '../lib/openings';
import { useSettings } from '../lib/settings';
import { CLASS_INFO, type MoveClass } from '../../../shared/analysisConfig';
import { REVIEW_DEPTH } from '../components/GameReview';
import { soundForSan } from '../lib/sounds';
import { useKeys } from '../lib/ui';

interface Document {
  id: number;
  variant: VariantId;
  initialFen: string;
  headers: Map<string, string>;
  comments: string[];
  tree: Tree;
  /** Where the other window was, when the miniplayer hands the board over. */
  view?: View;
  /** Opened from "Game Review": review it without being asked. */
  autoReview?: boolean;
}

interface View {
  /** The child taken at each step from the start to the position on the board. */
  line: number[];
  flipped: boolean;
  engineOn: boolean;
}

interface Handed {
  variant: VariantId;
  initialFen: string;
  pgn: string | null;
  view: View;
}

let ids = 0;

function blank(variant: VariantId, fen = initialFen(variant)): Document {
  createPosition(variant, fen);
  return { id: ++ids, variant, initialFen: fen, headers: makeHeaders(variant, fen, { Event: 'Analysis' }), comments: [], tree: new Node<MoveData>() };
}

const fromParsed = (g: ParsedGame): Document => ({ id: ++ids, variant: g.variant, initialFen: g.initialFen, headers: g.headers, comments: g.comments, tree: g.tree });

function restore(h: Handed): Document {
  const doc = h.pgn ? fromParsed(importPgn(h.pgn)[0]!) : blank(h.variant, h.initialFen);
  return { ...doc, view: h.view };
}

function nodesOf(tree: Tree, line: number[]): TreeNode[] {
  const out: TreeNode[] = [];
  let walk: Tree = tree;
  for (const i of line) {
    const child = walk.children[i];
    if (!child) break;
    out.push(child);
    walk = child;
  }
  return out;
}

export function Analysis() {
  const request = useRef(takeAnalysisRequest()).current;
  const resumed = useResumed<Handed>('analysis');
  const [loadError, setLoadError] = useState('');
  const [others, setOthers] = useState<ParsedGame[]>([]);
  const [doc, setDoc] = useState<Document>(() => {
    try {
      if (request?.pgn) return { ...fromParsed(importPgn(request.pgn)[0]!), autoReview: request.review };
      if (request?.fen) return blank(request.variant ?? 'standard', request.fen);
      if (!request && resumed) return restore(resumed);
    } catch {
      // fall through to an empty board
    }
    return blank('standard');
  });

  const loadPgn = (text: string) => {
    const games = importPgn(text);
    setDoc(fromParsed(games[0]!));
    setOthers(games.length > 1 ? games : []);
    setLoadError(games[0]!.truncated ? 'Some moves in this PGN are illegal and were left out.' : '');
  };

  useEffect(() => {
    if (request?.gameId) api.game(request.gameId).then(g => loadPgn(g.pgn)).catch(e => setLoadError(e.message));
  }, []);

  return (
    <AnalysisBoard key={doc.id} doc={doc}>
      <Loader
        error={loadError}
        games={others}
        onPick={g => setDoc(fromParsed(g))}
        variant={doc.variant}
        onLoadPgn={text => {
          try {
            loadPgn(text);
          } catch (e) {
            setLoadError((e as Error).message);
          }
        }}
        onLoadFen={(variant, fen) => {
          try {
            setDoc(blank(variant, fen.trim() || initialFen(variant)));
            setOthers([]);
            setLoadError('');
          } catch (e) {
            setLoadError((e as Error).message);
          }
        }}
      />
    </AnalysisBoard>
  );
}

function AnalysisBoard({ doc, children }: { doc: Document; children: React.ReactNode }) {
  const s = useSettings();
  const locked = useAssistLocked();
  // Open at the start of a loaded game.
  const [path, setPath] = useState<TreeNode[]>(() => nodesOf(doc.tree, doc.view?.line ?? []));
  const [version, setVersion] = useState(0);
  const [engineOn, setEngineOn] = useState(doc.view?.engineOn ?? false);
  const [flipped, setFlipped] = useState(doc.view?.flipped ?? false);
  const [retry, setRetry] = useState<Color | null>(null);
  const [saved, setSaved] = useState('');
  const current = path.at(-1);
  const node: Tree = current ?? doc.tree;
  const game = useMemo(() => Game.replay(doc.variant, doc.initialFen, path.map(n => n.data)), [doc, path]);
  const main = useMemo(() => mainline(doc.tree), [doc, version]);
  const onMain = path.every((n, i) => n.data === main[i]);

  const engineAllowed = supportsEngine(doc.variant) && !locked;
  const review = useReview(doc.variant, doc.initialFen, main.map(m => m.uci), engineAllowed, doc.autoReview ? REVIEW_DEPTH : undefined);
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!doc.autoReview || !engineAllowed || autoStarted.current) return;
    autoStarted.current = true;
    review.start();
  }, [engineAllowed]);

  const play = (input: string) => {
    const child = addMove(node, game.pos, input);
    if (!child) return setVersion(v => v + 1);
    soundForSan(child.data.san);
    setPath([...path, child]);
    setVersion(v => v + 1);
  };
  const live = useLiveAnalysis(game.pos, doc.variant, engineOn && engineAllowed && !review.running && !retry, play);

  const goMain = (ply: number) => {
    const out: TreeNode[] = [];
    let walk: Tree = doc.tree;
    while (out.length < ply && walk.children[0]) {
      out.push(walk.children[0]);
      walk = walk.children[0];
    }
    setPath(out);
  };
  const back = () => setPath(p => p.slice(0, -1));
  const forward = () => node.children[0] && setPath([...path, node.children[0]]);
  const end = () => {
    const out = [...path];
    let walk = node;
    while (walk.children[0]) {
      out.push(walk.children[0]);
      walk = walk.children[0];
    }
    setPath(out);
  };
  const orientation: Color = flipped ? 'black' : 'white';
  useKeys({ ArrowLeft: back, ArrowRight: forward, ArrowUp: () => setPath([]), ArrowDown: end, f: () => setFlipped(f => !f) });

  const parent: Tree = path.at(-2) ?? doc.tree;
  const remove = () => {
    if (!current) return;
    parent.children.splice(parent.children.indexOf(current), 1);
    back();
    setVersion(v => v + 1);
  };
  const promote = () => {
    // Move every step of the current line to the front of its siblings.
    let walk: Tree = doc.tree;
    for (const step of path) {
      walk.children.splice(walk.children.indexOf(step), 1);
      walk.children.unshift(step);
      walk = step;
    }
    setVersion(v => v + 1);
  };
  const setComment = (text: string) => {
    if (!current) return;
    const kept = (current.data.comments ?? []).filter(c => c.includes('[%'));
    const clocks = kept.map(c => c.match(/\[%[^\]]*\]/g)?.join(' ') ?? '').filter(Boolean);
    const next = [...clocks, ...(text ? [text.replace(/[{}]/g, '')] : [])];
    current.data.comments = next.length ? [next.join(' ')] : undefined;
    setVersion(v => v + 1);
  };

  const pgn = () => treeToPgn(doc.headers, doc.tree, doc.comments);
  const save = useHandover<Handed>('analysis', () => ({
    variant: doc.variant,
    initialFen: doc.initialFen,
    pgn: doc.tree.children.length ? pgn() : null,
    view: { line: path.map((n, i) => (path[i - 1] ?? doc.tree).children.indexOf(n)), flipped, engineOn },
  }));
  const names = { white: doc.headers.get('White') ?? 'White', black: doc.headers.get('Black') ?? 'Black' };
  // A review of a saved game adds its mistakes to the ones to practise.
  useEffect(() => {
    if (review.review) rememberMistakes(doc.variant, review.review, names);
  }, [review.review]);
  const fens = [doc.initialFen, ...path.map(n => n.data.fen)];
  const opening = useOpening(fens, doc.variant === 'standard');
  const reviewed = onMain && path.length ? review.review?.moves[path.length - 1] : undefined;
  const shapes: DrawShape[] = [...live.shapes];
  if (reviewed?.best && reviewed.best !== reviewed.uci && !engineOn) {
    // Show what would have been better than the move on the board.
    shapes.push(arrow(reviewed.best, 'green')!);
  }
  if (reviewed) shapes.push(badge(reviewed.uci, reviewed.kind));
  const score = live.score ?? (onMain ? review.review?.scores[path.length] ?? null : null);

  const [sheet, setSheet] = useState<Sheet>(null);
  // The strip shows the line being looked at, including the moves still ahead.
  const line = [...path];
  for (let walk: Tree = node; walk.children[0]; walk = walk.children[0]) line.push(walk.children[0]);

  if (retry && review.review) {
    const items = review.review.moves.filter(m => m.color === retry && (m.kind === 'mistake' || m.kind === 'blunder')).map(m => ({ ...m, variant: doc.variant }));
    return <RetryMistakes items={items} onDone={() => setRetry(null)} />;
  }

  return (
    <div className={`game-layout analysis${s.zen ? ' zen' : ''}`}>
      <div className="board-column">
        <div className="board-with-bar">
          {engineAllowed && (engineOn || review.review) && <EvalBar score={score} orientation={orientation} />}
          <Board
            pos={game.pos}
            variant={doc.variant}
            orientation={orientation}
            movable={game.autoResult()?.reason === 'checkmate' ? null : 'both'}
            lastMove={current?.data.uci}
            shapes={shapes}
            syncKey={version}
            onMove={play}
          />
        </div>
      </div>
      <PhoneControls sans={line.map(n => n.data.san)} initialFen={doc.initialFen} ply={path.length} onSelect={n => setPath(line.slice(0, n))} sheet={sheet} onSheet={setSheet} label="Engine" icon="cpu">
        {reviewed ? (
          <b>
            <span className="kind" style={{ background: CLASS_INFO[reviewed.kind].color }}>{CLASS_INFO[reviewed.kind].glyph}</span>
            {CLASS_INFO[reviewed.kind].label}
          </b>
        ) : (
          <b>{review.running ? 'Reviewing…' : 'Analysis'}</b>
        )}
        {engineAllowed && (
          <button className={engineOn ? 'active' : ''} onClick={() => setEngineOn(o => !o)}>{engineOn ? 'Stop engine' : 'Start engine'}</button>
        )}
      </PhoneControls>
      <aside className={`side${sheet ? ' open' : ''}`} data-sheet={sheet}>
        <section className="card">
          <div className="row spread">
            <strong>Analysis · {VARIANTS[doc.variant].name}</strong>
            {engineAllowed && (
              <button className={engineOn ? 'active' : ''} onClick={() => setEngineOn(o => !o)}>Engine {engineOn ? 'on' : 'off'}</button>
            )}
          </div>
          {doc.headers.get('White') !== '?' && <div className="muted">{names.white} – {names.black} · {doc.headers.get('Result')}</div>}
          {locked && <p className="warn">Engine and opening names are disabled while a live game is running.</p>}
          {!supportsEngine(doc.variant) && <p className="muted">Engine analysis is available for Standard and Chess960 only.</p>}
          {opening && <p className="opening">{opening}</p>}
          {reviewed && (
            <p>
              <span className="kind" style={{ background: CLASS_INFO[reviewed.kind].color }}>{CLASS_INFO[reviewed.kind].glyph}</span>
              <b>{reviewed.san}</b> · {CLASS_INFO[reviewed.kind].label}
            </p>
          )}
          {live.panel}
        </section>
        <section className="card in-more keep-moves">
          <a className="button phone-only" href="#/"><Icon name="home" />Home</a>
          <VariationTree tree={doc.tree} initialFen={doc.initialFen} current={current} review={review.review} onSelect={setPath} />
          <div className="row nav">
            <button onClick={() => setPath([])} aria-label="Start"><Icon name="first" /></button>
            <button onClick={back} aria-label="Back"><Icon name="prev" /></button>
            <button onClick={forward} aria-label="Forward"><Icon name="next" /></button>
            <button onClick={end} aria-label="End"><Icon name="last" /></button>
            <button disabled={!current || onMain} onClick={promote}>Make main line</button>
            <ConfirmButton disabled={!current} onConfirm={remove}>Delete from here</ConfirmButton>
          </div>
          {current && (
            <input aria-label="Move comment" placeholder="Comment on this move" value={readComments(current.data).text} onChange={e => setComment(e.target.value)} />
          )}
          <ViewToggles onFlip={() => { setFlipped(f => !f); setSheet(null); }} />
          <MiniButton
            route="analysis"
            before={() => {
              save();
              // What was opened here is now part of the handed-over board.
              clearHandoff('');
            }}
          />
          <ExportButtons pos={game.pos} orientation={orientation} lastMove={current?.data.uci} pgn={pgn} />
          <div className="row">
            <button
              disabled={!doc.tree.children.length}
              onClick={() => api.keepGame(pgn(), 'analysis').then(() => setSaved('Saved to history'), e => setSaved(e.message))}
            >
              Save to history
            </button>
            <span className="muted">{saved}</span>
          </div>
          <div className="muted fen">{fenOf(game.pos)}</div>
        </section>
        {engineAllowed && main.length > 0 && (
          <section className="card">
            <ReviewPanel state={review} initialFen={doc.initialFen} ply={onMain ? path.length : 0} names={names} onSelect={n => { goMain(n); setSheet(null); }} onRetry={setRetry} />
          </section>
        )}
        {children}
      </aside>
    </div>
  );
}

/** The verdict on a move, pinned to the corner of the square it went to. */
function badge(uci: string, kind: MoveClass): DrawShape {
  const { color, glyph } = CLASS_INFO[kind];
  return {
    orig: lastMoveSquares(uci)!.at(-1)!,
    customSvg: {
      html: `<circle cx="78" cy="22" r="21" fill="${color}" stroke="#fff" stroke-width="3"/><text x="78" y="31" font-size="26" font-weight="800" text-anchor="middle" fill="#fff">${glyph}</text>`,
    },
  };
}

function Loader({ error, games, variant, onPick, onLoadPgn, onLoadFen }: {
  error: string;
  games: ParsedGame[];
  variant: VariantId;
  onPick: (g: ParsedGame) => void;
  onLoadPgn: (text: string) => void;
  onLoadFen: (variant: VariantId, fen: string) => void;
}) {
  const [text, setText] = useState('');
  const [fen, setFen] = useState('');
  const [chosen, setChosen] = useState(variant);
  return (
    <details className="card loader in-more" open={!!error}>
      <summary>Load a game or position</summary>
      {error && <p className="warn">{error}</p>}
      {games.length > 1 && (
        <label>
          Games in this file
          <select onChange={e => onPick(games[Number(e.target.value)]!)}>
            {games.map((g, i) => <option key={i} value={i}>{i + 1}. {g.headers.get('White')} – {g.headers.get('Black')}</option>)}
          </select>
        </label>
      )}
      <label>
        PGN (paste, or drop a file here)
        <textarea
          rows={4}
          value={text}
          onChange={e => setText(e.target.value)}
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault();
            void e.dataTransfer.files[0]?.text().then(onLoadPgn);
          }}
        />
      </label>
      <div className="row wrap">
        <button disabled={!text.trim()} onClick={() => onLoadPgn(text)}>Load PGN</button>
        <input type="file" accept=".pgn,text/plain" aria-label="PGN file" onChange={e => void e.target.files?.[0]?.text().then(onLoadPgn)} />
      </div>
      <label>Variant<VariantSelect value={chosen} onChange={setChosen} /></label>
      <label>FEN (empty = start position)<input value={fen} onChange={e => setFen(e.target.value)} /></label>
      <button onClick={() => onLoadFen(chosen, fen)}>Set up board</button>
    </details>
  );
}
