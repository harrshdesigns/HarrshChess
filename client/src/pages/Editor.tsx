import { Icon } from '../components/Icon';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import { Board as BoardState } from 'chessops/board';
import { makeBoardFen, makeFen, parseBoardFen, parseFen } from 'chessops/fen';
import { defaultSetup, emptySetup, Material, RemainingChecks, type Setup } from 'chessops/setup';
import { SquareSet } from 'chessops/squareSet';
import { COLORS, type Color, type Piece, type Role } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { useEffect, useRef, useState } from 'react';
import { createPosition, initialFen, supportsEngine, VARIANTS, type VariantId } from '../../../shared/variants';
import { CopyButton } from '../components/Common';
import { VariantSelect } from '../components/Setup';
import { serverInfo, useAssistLocked } from '../lib/api';
import { openAnalysis, openWithPosition } from '../lib/handoff';
import { STANDALONE } from '../lib/standalone';
import { pieceUrl, useSettings } from '../lib/settings';

const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
const CASTLES = [
  { key: 'K', label: 'White O-O', color: 'white', corner: 7 },
  { key: 'Q', label: 'White O-O-O', color: 'white', corner: 0 },
  { key: 'k', label: 'Black O-O', color: 'black', corner: 63 },
  { key: 'q', label: 'Black O-O-O', color: 'black', corner: 56 },
] as const;

type Tool = Piece | 'erase' | 'move';

/** The castling rook for a side: the outermost rook on that side of the king (covers Chess960). */
function castleRook(board: BoardState, color: Color, kingside: boolean): number | undefined {
  const king = board.kingOf(color);
  const rank = color === 'white' ? 0 : 7;
  if (king === undefined || Math.floor(king / 8) !== rank) return undefined;
  const rooks = [...board.pieces(color, 'rook')].filter(sq => Math.floor(sq / 8) === rank && (kingside ? sq > king : sq < king));
  return kingside ? rooks.at(-1) : rooks[0];
}

function withVariantFields(setup: Setup, variant: VariantId): Setup {
  return {
    ...setup,
    pockets: variant === 'crazyhouse' ? setup.pockets ?? Material.empty() : undefined,
    remainingChecks: variant === 'threecheck' ? setup.remainingChecks ?? RemainingChecks.default() : undefined,
  };
}

export function Editor() {
  const s = useSettings();
  const locked = useAssistLocked();
  const info = serverInfo.use();
  const [variant, setVariant] = useState<VariantId>('standard');
  const [setup, setSetup] = useState<Setup>(() => defaultSetup());
  const [tool, setTool] = useState<Tool>('move');
  const [orientation, setOrientation] = useState<Color>('white');
  const [fenText, setFenText] = useState('');
  const [fenError, setFenError] = useState('');
  const element = useRef<HTMLDivElement>(null);
  const ground = useRef<Api | null>(null);
  const toolRef = useRef(tool);
  toolRef.current = tool;

  const fen = makeFen(setup);
  let problem = '';
  try {
    createPosition(variant, fen);
  } catch (e) {
    problem = (e as Error).message;
  }

  const setBoard = (board: BoardState) =>
    setSetup(previous => {
      // Keep only castling rights whose rook and king are still in place.
      let castlingRights = SquareSet.empty();
      for (const sq of previous.castlingRights) {
        const rook = board.get(sq);
        if (rook?.role === 'rook' && (castleRook(board, rook.color, true) === sq || castleRook(board, rook.color, false) === sq)) {
          castlingRights = castlingRights.with(sq);
        }
      }
      return { ...previous, board, castlingRights, epSquare: undefined };
    });

  const readBoard = () => {
    const board = parseBoardFen(ground.current!.getFen());
    if (board.isOk) setBoard(board.value);
  };

  useEffect(() => {
    ground.current = Chessground(element.current!, {
      movable: { free: true, color: 'both' },
      premovable: { enabled: false },
      draggable: { showGhost: true, deleteOnDropOff: true },
      highlight: { lastMove: false },
      events: {
        change: () => queueMicrotask(readBoard),
        select: key => {
          const chosen = toolRef.current;
          if (chosen === 'move') return;
          ground.current!.setPieces(new Map([[key, chosen === 'erase' ? undefined : { ...chosen }]]));
          ground.current!.selectSquare(null);
          queueMicrotask(readBoard);
        },
      },
    });
    return () => ground.current!.destroy();
  }, []);

  const boardFen = makeBoardFen(setup.board);
  useEffect(() => {
    ground.current!.set({ fen: boardFen, orientation, selectable: { enabled: tool === 'move' }, draggable: { enabled: tool === 'move' } });
  }, [boardFen, orientation, tool]);
  useEffect(() => {
    setFenText(fen);
    setFenError('');
  }, [fen]);

  const applyFen = (text: string) => {
    const parsed = parseFen(text.trim());
    if (parsed.isErr) return setFenError('That FEN cannot be read');
    setSetup(withVariantFields(parsed.value, variant));
    setFenError('');
  };

  const toggleCastle = (c: (typeof CASTLES)[number], on: boolean) => {
    const rook = castleRook(setup.board, c.color, c.corner % 8 === 7);
    if (rook === undefined) return;
    setSetup({ ...setup, castlingRights: on ? setup.castlingRights.with(rook) : setup.castlingRights.without(rook) });
  };
  const hasCastle = (c: (typeof CASTLES)[number]) => {
    const rook = castleRook(setup.board, c.color, c.corner % 8 === 7);
    return rook !== undefined && setup.castlingRights.has(rook);
  };

  const choice = { variant, startFen: fen, chess960: '' };
  const spares = (color: Color) => (
    <div className="spares">
      {ROLES.map(role => {
        const active = typeof tool === 'object' && tool.color === color && tool.role === role;
        return (
          <button
            key={role}
            className={`pocket-piece${active ? ' active' : ''}`}
            title={`${color} ${role}`}
            onClick={() => setTool(active ? 'move' : { color, role })}
            onMouseDown={e => ground.current!.dragNewPiece({ color, role }, e.nativeEvent, true)}
          >
            <img src={pieceUrl(s.pieces, color, role)} alt={`${color} ${role}`} draggable={false} />
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="game-layout">
      <div className="board-column">
        {spares(orientation === 'white' ? 'black' : 'white')}
        <div className="board-box"><div ref={element} className="board" /></div>
        {spares(orientation)}
      </div>
      <aside className="side">
        <section className="card">
          <h3>Position editor</h3>
          <p className="muted">Drag pieces, drag them off the board to remove, or pick a piece below the board and click squares.</p>
          <div className="row wrap">
            <button className={tool === 'move' ? 'active' : ''} onClick={() => setTool('move')}><Icon name="move" />Move</button>
            <button className={tool === 'erase' ? 'active' : ''} onClick={() => setTool('erase')}><Icon name="eraser" />Erase</button>
            <button onClick={() => setSetup(withVariantFields(parseFen(makeFen(createPosition(variant, defaultFen(variant)).toSetup())).unwrap(), variant))}>Start position</button>
            <button onClick={() => setSetup(withVariantFields(emptySetup(), variant))}>Clear</button>
            <button onClick={() => setOrientation(o => (o === 'white' ? 'black' : 'white'))}><Icon name="flip" />Flip</button>
          </div>
          <label>
            Variant
            <VariantSelect value={variant} onChange={v => { setVariant(v); setSetup(withVariantFields(setup, v)); }} />
          </label>
          <label>
            To move
            <select value={setup.turn} onChange={e => setSetup({ ...setup, turn: e.target.value as Color, epSquare: undefined })}>
              {COLORS.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <div className="row wrap">
            {CASTLES.map(c => (
              <label key={c.key} className="check">
                <input type="checkbox" checked={hasCastle(c)} disabled={castleRook(setup.board, c.color, c.corner % 8 === 7) === undefined} onChange={e => toggleCastle(c, e.target.checked)} />
                {c.label}
              </label>
            ))}
          </div>
          <label>
            En passant square (e.g. e3)
            <input
              maxLength={2}
              defaultValue={setup.epSquare === undefined ? '' : makeSquare(setup.epSquare)}
              key={setup.epSquare ?? 'none'}
              onBlur={e => setSetup({ ...setup, epSquare: parseSquare(e.target.value.toLowerCase()) })}
            />
          </label>
          <label>
            FEN
            <input value={fenText} data-testid="editor-fen" onChange={e => setFenText(e.target.value)} onKeyDown={e => e.key === 'Enter' && applyFen(fenText)} onBlur={() => fenText !== fen && applyFen(fenText)} />
          </label>
          {fenError && <p className="warn">{fenError}</p>}
          <p className={problem ? 'warn' : 'good'} data-testid="legality">{problem || `Legal ${VARIANTS[variant].name} position`}</p>
          <div className="row wrap">
            <CopyButton text={fen}>Copy FEN</CopyButton>
            <button disabled={!!problem} onClick={() => openAnalysis({ variant, fen })}>Analyse</button>
            <button disabled={!!problem} onClick={() => openWithPosition('/local', choice)}>Pass and play</button>
            <button disabled={!!problem || locked || !supportsEngine(variant)} onClick={() => openWithPosition('/computer', choice)}>Play Stockfish</button>
            {(info?.isHost || STANDALONE) && <button disabled={!!problem} onClick={() => openWithPosition('/', choice)}>Host a game</button>}
          </div>
        </section>
      </aside>
    </div>
  );
}

function defaultFen(variant: VariantId): string {
  // Chess960 has no single start; the editor begins from the normal one.
  return variant === 'chess960' ? makeFen(defaultSetup()) : initialFen(variant);
}
