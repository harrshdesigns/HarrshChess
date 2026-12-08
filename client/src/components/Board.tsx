import { Icon } from './Icon';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type { Position } from 'chessops/chess';
import { makeBoardFen } from 'chessops/fen';
import { isDrop, type Color, type Role } from 'chessops/types';
import { makeSquare, makeUci, opposite, parseSquare, parseUci, roleToChar } from 'chessops/util';
import { useEffect, useRef, useState } from 'react';
import { destsOf, isPromotionMove, legalMove } from '../../../shared/game';
import type { VariantId } from '../../../shared/variants';
import { pieceUrl, useSettings } from '../lib/settings';
import { playSound } from '../lib/sounds';

const POCKET_ROLES: Role[] = ['pawn', 'knight', 'bishop', 'rook', 'queen'];

export interface BoardProps {
  pos: Position;
  variant: VariantId;
  orientation: Color;
  /** Who may move pieces on this board now. */
  movable?: Color | 'both' | null;
  lastMove?: string;
  onMove?: (uci: string) => void;
  /** Colour that may queue premoves while waiting. */
  premoveFor?: Color | null;
  shapes?: DrawShape[];
  /** Ask for confirmation before a move is sent (when the setting is on). */
  confirmable?: boolean;
  /** Change this to force the board back to `pos` (for example after a rejected move). */
  syncKey?: unknown;
  /** Drawn over the board, for example the result of a finished game. */
  banner?: React.ReactNode;
}

export function lastMoveSquares(uci: string | undefined): Key[] | undefined {
  const move = uci ? parseUci(uci) : undefined;
  if (!move) return undefined;
  return isDrop(move) ? [makeSquare(move.to)] : [makeSquare(move.from), makeSquare(move.to)];
}

const dropUci = (role: Role, key: Key) => `${roleToChar(role).toUpperCase()}@${key}`;

export function Board(props: BoardProps) {
  const { pos, variant, orientation, movable = null, lastMove, premoveFor = null, shapes, syncKey } = props;
  const s = useSettings();
  const element = useRef<HTMLDivElement>(null);
  const ground = useRef<Api | null>(null);
  const [promotion, setPromotion] = useState<{ from: Key; to: Key } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [drop, setDrop] = useState<Role | null>(null);
  const [resync, setResync] = useState(0);
  const latest = useRef({ props, drop, s });
  latest.current = { props, drop, s };
  const fen = makeBoardFen(pos.board);

  const reset = () => {
    setPromotion(null);
    setPending(null);
    setDrop(null);
    setResync(n => n + 1);
  };

  const submit = (uci: string, premove = false) => {
    const { props, s } = latest.current;
    if (props.confirmable && s.confirmMove && !premove) setPending(uci);
    else props.onMove?.(uci);
  };

  const onBoardMove = (from: Key, to: Key, premove: boolean) => {
    const { props, s } = latest.current;
    if (isPromotionMove(props.pos, parseSquare(from)!, parseSquare(to)!)) {
      if (s.autoQueen || premove) submit(`${from}${to}q`, premove);
      else setPromotion({ from, to });
    } else submit(from + to, premove);
  };

  const tryDrop = (role: Role, key: Key, premove = false) => {
    const uci = dropUci(role, key);
    setDrop(null);
    if (legalMove(latest.current.props.pos, uci)) submit(uci, premove);
    else reset();
  };

  useEffect(() => {
    const api = Chessground(element.current!, {
      movable: {
        free: false,
        events: {
          after: (from, to, meta) => onBoardMove(from, to, meta.premove),
          afterNewPiece: (role, key, meta) => tryDrop(role, key, meta.predrop),
        },
      },
      events: {
        select: key => {
          const role = latest.current.drop;
          if (role) tryDrop(role, key);
        },
      },
    });
    ground.current = api;
    return () => api.destroy();
  }, []);

  useEffect(() => {
    const api = ground.current!;
    setPromotion(null);
    setPending(null);
    const mayMove = movable === 'both' || movable === pos.turn;
    api.set({
      fen,
      orientation,
      turnColor: pos.turn,
      check: pos.isCheck() ? pos.turn : false,
      lastMove: lastMoveSquares(lastMove) ?? [],
      animation: { enabled: s.animation > 0, duration: s.animation },
      autoCastle: variant !== 'chess960',
      movable: {
        color: movable === 'both' ? 'both' : movable ?? undefined,
        dests: mayMove ? destsOf(pos, variant) : new Map(),
        showDests: s.showDests,
        rookCastle: true,
      },
      premovable: { enabled: s.premove && !!premoveFor, showDests: s.showDests },
      predroppable: { enabled: s.premove && !!premoveFor && !!pos.pockets },
      draggable: { enabled: true, showGhost: true },
      drawable: { enabled: true, visible: true },
    });
    if (premoveFor && pos.turn === premoveFor) {
      api.playPremove();
      api.playPredrop(d => !!legalMove(pos, dropUci(d.role, d.key)));
    } else if (!premoveFor) {
      api.cancelPremove();
      api.cancelPredrop();
    }
  }, [fen, pos.turn, orientation, movable, lastMove, premoveFor, variant, s.animation, s.showDests, s.premove, syncKey, resync]);

  // Braces matter here: an effect must not hand chessground's return value back to React as a cleanup.
  useEffect(() => {
    ground.current!.redrawAll();
  }, [s.pieces]);

  const shapeKey = JSON.stringify(shapes ?? []);
  useEffect(() => {
    ground.current!.setAutoShapes(shapes ?? []);
  }, [shapeKey]);

  const promotionRoles: Role[] = ['queen', 'knight', 'rook', 'bishop', ...(variant === 'antichess' ? ['king' as Role] : [])];

  const pocket = (color: Color) =>
    pos.pockets && (
      <div className="pocket">
        {POCKET_ROLES.map(role => {
          const count = pos.pockets![color][role];
          const usable = count > 0 && (movable === 'both' ? pos.turn === color : movable === color || premoveFor === color);
          const grab = (e: React.MouseEvent | React.TouchEvent) => {
            if (!usable) return;
            e.preventDefault();
            if (pos.turn === color) setDrop(role);
            ground.current!.dragNewPiece({ role, color }, e.nativeEvent as MouseEvent);
          };
          return (
            <button
              key={role}
              className={`pocket-piece${drop === role && pos.turn === color ? ' active' : ''}`}
              disabled={!usable}
              onMouseDown={grab}
              onTouchStart={grab}
              title={`Drop a ${role}`}
            >
              <img src={pieceUrl(s.pieces, color, role)} alt={role} draggable={false} />
              <span>{count}</span>
            </button>
          );
        })}
      </div>
    );

  return (
    <div className="board-area">
      {pocket(opposite(orientation))}
      <div className={`board-box${s.blindfold ? ' blindfold' : ''}${s.coordinates ? '' : ' no-coords'}`} data-fen={fen}>
        <div ref={element} className="board" />
        {props.banner}
        {promotion && (
          <div className="overlay" onClick={reset}>
            <div className="promotion" onClick={e => e.stopPropagation()}>
              {promotionRoles.map(role => (
                <button
                  key={role}
                  title={role}
                  aria-label={`Promote to ${role}`}
                  onClick={() => {
                    setPromotion(null);
                    submit(makeUci({ from: parseSquare(promotion.from)!, to: parseSquare(promotion.to)!, promotion: role }));
                  }}
                >
                  <img src={pieceUrl(s.pieces, pos.turn, role)} alt={role} />
                </button>
              ))}
              <button onClick={reset} aria-label="Cancel promotion"><Icon name="close" /></button>
            </div>
          </div>
        )}
      </div>
      {pocket(orientation)}
      {pending && (
        <div className="row confirm-bar">
          <span>Play this move?</span>
          <button
            className="primary"
            onClick={() => {
              setPending(null);
              props.onMove?.(pending);
            }}
          >
            Confirm
          </button>
          <button onClick={reset}>Cancel</button>
        </div>
      )}
      {s.keyboardInput && props.onMove && (
        <MoveInput
          idle={!movable}
          onSubmit={text => {
            const move = (movable === 'both' || movable === pos.turn) && legalMove(pos, text);
            if (!move) {
              playSound('wrong');
              return false;
            }
            props.onMove?.(makeUci(move));
            return true;
          }}
        />
      )}
    </div>
  );
}

/** `idle` = nobody may move right now. The box stays in place so the board does not change size. */
function MoveInput({ idle, onSubmit }: { idle: boolean; onSubmit: (text: string) => boolean }) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  return (
    <form
      className="row move-input"
      onSubmit={e => {
        e.preventDefault();
        if (idle) return;
        if (onSubmit(text.trim())) setText('');
        else setBad(true);
      }}
    >
      <input
        value={text}
        onChange={e => {
          setText(e.target.value);
          setBad(false);
        }}
        className={bad ? 'bad' : ''}
        placeholder="Type a move: Nf3, e2e4, O-O"
        aria-label="Move input"
        readOnly={idle}
      />
      <button disabled={idle}>Play</button>
    </form>
  );
}
