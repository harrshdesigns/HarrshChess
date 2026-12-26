import { outgoing } from '../lib/friends';
import { ShareButton } from '../components/ShareButton';
import { useKeepAwake } from '../lib/device';
import { Icon } from '../components/Icon';
import type { Color } from 'chessops/types';
import { opposite } from 'chessops/util';
import { useEffect, useMemo, useRef, useState } from 'react';
import { describeTimeControl } from '../../../shared/clock';
import { Game, resultText } from '../../../shared/game';
import { gameToPgn } from '../../../shared/pgn';
import { MAX_CHAT, type ChatLine, type GameAction, type RoomState } from '../../../shared/protocol';
import { supportsEngine, VARIANTS } from '../../../shared/variants';
import { Board } from '../components/Board';
import { ConfirmButton, CopyButton, ExportButtons, ViewToggles } from '../components/Common';
import { PhoneControls, type Sheet } from '../components/PhoneControls';
import { MoveList } from '../components/MoveList';
import { PlayerBar, type ClockView } from '../components/PlayerBar';
import { ResultBanner } from '../components/ResultBanner';
import { GameReview } from '../components/GameReview';
import { liveRoom, refreshInfo, useAssistLocked } from '../lib/api';
import { saveDeviceGames } from '../lib/deviceGames';
import { openAnalysis } from '../lib/handoff';
import { inMiniWindow, MiniButton } from '../lib/mini';
import { useOpening } from '../lib/openings';
import { useRoom, type RoomConnection } from '../lib/room';
import { STANDALONE } from '../lib/standalone';
import { setSetting, settings, useSettings } from '../lib/settings';
import { playSound, soundForSan } from '../lib/sounds';
import { useKeys } from '../lib/ui';
import { LanAddresses, ShareLink } from './Home';

const PRESET_MESSAGES = ['Good luck!', 'Have fun!', 'Nice move!', 'Good game', 'Well played', 'One moment', 'Rematch?'];

export function Room({ code, watch, online }: { code: string; watch: boolean; online: boolean }) {
  const s = useSettings();
  const room = useRoom(code, s.name, watch, online);
  const { state } = room;

  useEffect(() => {
    liveRoom.set(!!state?.fairPlay);
    void refreshInfo();
  }, [state?.fairPlay]);
  useEffect(() => () => {
    liveRoom.set(false);
    setTimeout(() => void refreshInfo(), 300);
  }, []);

  if (room.fatal) {
    return (
      <div className="page">
        <div className="card">
          <h2>{room.fatal}</h2>
          <div className="row">
            <button className="primary" onClick={() => location.reload()}>Try again</button>
            <a href="#/">Back to the lobby</a>
          </div>
        </div>
      </div>
    );
  }
  if (!state) {
    return (
      <div className="page">
        <p>Connecting to room {code}…</p>
        {online && <p className="muted">Whoever created the room needs to have the app open, both sides need internet and the latest version, and on a PC the room must be made with “Over the internet”. <a href="#/">Back to the lobby</a></p>}
      </div>
    );
  }
  return <RoomView code={code} room={room} state={state} online={online} />;
}

function RoomView({ code, room, state, online }: { code: string; room: RoomConnection; state: RoomState; online: boolean }) {
  const s = useSettings();
  const { role, presence, send } = room;
  const me: Color | null = role === 'spectator' ? null : role;
  const [flipped, setFlipped] = useState(false);
  const sent = outgoing.use();
  const calling = sent?.room === code && sent.state === 'calling' ? sent : null;
  const [sheet, setSheet] = useState<Sheet>(null);
  const said = state.chat.filter(l => l.role !== 'system').length;
  const [readChat, setReadChat] = useState(said);
  const unread = !s.muteChat && sheet !== 'more' && said > readChat;
  useEffect(() => {
    if (sheet === 'more') setReadChat(said);
  }, [sheet, said]);
  /** null = follow the game; otherwise the number of moves shown. */
  const [viewPly, setViewPly] = useState<number | null>(null);

  const game = useMemo(
    () => Game.replay(state.options.variant, state.initialFen, state.moves),
    [state.options.variant, state.initialFen, state.moves],
  );
  const total = state.moves.length;
  const ply = viewPly === null ? total : Math.min(viewPly, total);
  const shown = useMemo(
    () => (ply === total ? game : Game.replay(state.options.variant, state.initialFen, state.moves.slice(0, ply))),
    [game, ply],
  );
  const live = ply === total;
  const orientation: Color = (me ?? 'white') === 'white' !== flipped ? 'white' : 'black';
  const playing = state.status === 'playing';
  const lastMove = state.moves[ply - 1]?.uci;
  // Opening names are engine-like help, so they only appear once the game is over.
  const opening = useOpening([state.initialFen, ...state.moves.slice(0, ply).map(m => m.fen)], !state.fairPlay && state.options.variant === 'standard');

  const select = (n: number) => setViewPly(n >= total ? null : n);
  useKeys({
    ArrowLeft: () => select(Math.max(0, ply - 1)),
    ArrowRight: () => select(ply + 1),
    ArrowUp: () => select(0),
    ArrowDown: () => select(total),
    f: () => setFlipped(f => !f),
  });

  useGameSounds(state);
  useDeviceHistory(state);

  const names = (c: Color) => state.players[c]?.name ?? 'Waiting…';
  const pgn = () => gameToPgn(state.options.variant, state.initialFen, state.moves, {
    white: names('white'), black: names('black'), result: state.result, timeControl: state.options.timeControl,
  });

  const clockFor = (c: Color): ClockView | null => {
    if (!state.clock) return null;
    // While browsing history the clocks keep showing the live values.
    const running = playing && state.clock.running === c;
    return { ms: state.clock[c], running, delay: running ? state.clock.delay : 0, hold: running ? state.clock.hold : null, at: room.receivedAt };
  };

  const bar = (color: Color) => {
    const seen = presence?.players[color];
    return (
      <PlayerBar
        color={color}
        name={names(color)}
        title={state.players[color]?.title ?? null}
        pos={shown.pos}
        initialFen={state.initialFen}
        clock={clockFor(color)}
        warn={color === me}
        extra={
          <>
            {color === me && <span className="badge">you</span>}
            {state.players[color] && <span className="badge score" title="Match score">{state.players[color]!.score}</span>}
            {state.players[color] && seen && (
              seen.connected ? (
                <span className="presence on" title="Connected">{seen.ping === null ? '' : `${seen.ping} ms`}</span>
              ) : (
                <span className="presence off">disconnected{playing && state.clock ? ` · grace ${Math.ceil(seen.grace / 1000)}s` : ''}</span>
              )
            )}
          </>
        }
      />
    );
  };

  const locked = useAssistLocked();
  const reviewable = state.status === 'over' && !state.fairPlay && !locked && state.result?.reason !== 'aborted' && total >= 2 && supportsEngine(state.options.variant);

  const act = (action: GameAction) => send({ t: 'action', action });
  const theirDraw = me && state.offers.draw === opposite(me);
  const theirTakeback = me && state.offers.takeback === opposite(me);
  const theirRematch = !!me && state.offers.rematch.some(c => c !== me);
  // What needs an answer, or the room code to pass on, opens by itself on a phone.
  const asking = !!(theirDraw || theirTakeback || theirRematch || (me && state.status === 'waiting'));
  useEffect(() => setSheet(asking ? 'game' : null), [asking, state.status]);
  useKeepAwake(!state.result);

  return (
    <div className={`game-layout${s.zen ? ' zen' : ''}`}>
      <div className="board-column">
        {bar(opposite(orientation))}
        <Board
          pos={shown.pos}
          variant={state.options.variant}
          orientation={orientation}
          movable={me && playing && live && room.online ? me : null}
          premoveFor={me && playing && live ? me : null}
          lastMove={lastMove}
          banner={state.result && (
            <ResultBanner key={state.gameNumber} result={state.result} me={me} names={{ white: names('white'), black: names('black') }}>
              {reviewable && <button className="primary" onClick={() => openAnalysis({ pgn: pgn(), review: true })}>Game Review</button>}
              <ShareButton pos={shown.pos} orientation={orientation} lastMove={lastMove} pgn={pgn} />
            </ResultBanner>
          )}
          confirmable
          syncKey={`${room.receivedAt}:${room.rejected}`}
          onMove={uci => send({ t: 'move', uci, ply: total })}
        />
        {bar(orientation)}
      </div>

      <PhoneControls sans={state.moves.map(m => m.san)} initialFen={state.initialFen} ply={ply} onSelect={select} sheet={sheet} onSheet={setSheet} note={!room.online ? 'Connection lost. Reconnecting…' : room.notice || (state.adjourned ? 'Game paused until both players are back.' : '')} unread={unread}>
        {calling && (
          <>
            <b>Waiting for <span translate="no">{calling.name}</span></b>
            <button onClick={calling.cancel}>Cancel challenge</button>
          </>
        )}
      </PhoneControls>
      <aside className={`side${sheet ? ' open' : ''}`} data-sheet={sheet}>
        {calling && (
          <section className="card challenge-wait">
            <p>Waiting for <b translate="no">{calling.name}</b> to accept your challenge.</p>
            <button onClick={calling.cancel}>Cancel challenge</button>
          </section>
        )}
        <section className="card">
          <div className="row spread">
            <div>
              <strong>{online ? 'Online room' : 'Room'} <span className="room-code" data-testid="room-code">{state.code}</span></strong>
              <div className="muted">
                {VARIANTS[state.options.variant].name} · {describeTimeControl(state.options.timeControl)} · {state.options.rated ? 'rated' : 'casual'} · game {state.gameNumber}
                {!me && ' · spectating'}
                {presence?.spectators ? ` · ${presence.spectators} watching` : ''}
              </div>
            </div>
            <CopyButton text={state.code}>Copy code</CopyButton>
          </div>
          {!room.online && <p className="warn">Connection lost. Reconnecting…</p>}
          {room.notice && <p className="warn">{room.notice}</p>}
          {state.adjourned && <p className="warn">Game paused. It continues when both players are back.</p>}
          {state.status === 'waiting' && (
            <>
              <p>Waiting for the second player. Give them the room code <b className="room-code">{state.code}</b>.</p>
              {online ? <Invite code={state.code} /> : <LanAddresses />}
            </>
          )}
          {state.result && <p className="result" data-testid="result">{resultText(state.result)}</p>}
          {opening && <p className="opening">{opening}</p>}
          {state.fairPlay && <p className="muted fair">Fair play: engine, hints and opening names are off while the game is live.</p>}
        </section>

        {me && state.status !== 'waiting' && (
          <section className="card controls">
            {theirDraw && (
              <div className="offer">
                <span>Your opponent offers a draw</span>
                <button className="primary" onClick={() => act('acceptDraw')}>Accept draw</button>
                <button onClick={() => act('declineDraw')}>Decline</button>
              </div>
            )}
            {theirTakeback && (
              <div className="offer">
                <span>Your opponent asks for a takeback</span>
                <button className="primary" onClick={() => act('acceptTakeback')}>Allow</button>
                <button onClick={() => act('declineTakeback')}>Refuse</button>
              </div>
            )}
            {playing && (
              <div className="row wrap">
                {total < 2 && <ConfirmButton onConfirm={() => act('abort')}>Abort</ConfirmButton>}
                <ConfirmButton onConfirm={() => act('resign')}><Icon name="flag" />Resign</ConfirmButton>
                {state.offers.draw === me ? (
                  <button onClick={() => act('declineDraw')}>Withdraw draw offer</button>
                ) : (
                  <button onClick={() => act('offerDraw')}>Offer draw</button>
                )}
                {state.claim && game.turn === me && (
                  <button className="primary" onClick={() => act('claimDraw')}>
                    Claim draw ({state.claim === 'fifty' ? '50 moves' : 'repetition'})
                  </button>
                )}
                <button disabled={state.offers.takeback !== null || total === 0} onClick={() => act('requestTakeback')}>
                  {state.offers.takeback === me ? 'Takeback requested…' : <><Icon name="undo" />Takeback</>}
                </button>
                {state.clock && <button onClick={() => act('addTime')}>+15s opponent</button>}
              </div>
            )}
            {state.status === 'over' && (
              <div className="row wrap">
                <button className="primary" disabled={state.offers.rematch.includes(me)} onClick={() => act('rematch')}>
                  {state.offers.rematch.includes(me) ? 'Rematch requested…' : state.offers.rematch.length ? 'Accept rematch' : 'Rematch'}
                </button>
                {state.offers.rematch.some(c => c !== me) && <button onClick={() => act('declineRematch')}>Decline</button>}
              </div>
            )}
          </section>
        )}

        {reviewable && !inMiniWindow() && (
          <GameReview
            key={state.gameNumber}
            variant={state.options.variant}
            initialFen={state.initialFen}
            ucis={state.moves.map(m => m.uci)}
            names={{ white: names('white'), black: names('black') }}
            pgn={pgn}
          />
        )}

        <section className="card in-more">
          <a className="button phone-only" href="#/"><Icon name="home" />Home</a>
          <MoveList sans={state.moves.map(m => m.san)} initialFen={state.initialFen} ply={ply} onSelect={select} />
          <ViewToggles onFlip={() => { setFlipped(f => !f); setSheet(null); }} />
          <MiniButton route={`${online ? 'online' : 'room'}/${state.code}${me ? '' : '/watch'}`} />
          {!state.fairPlay && total > 0 && (
            <button className="primary" onClick={() => openAnalysis({ pgn: pgn() })}>Analyse this game</button>
          )}
          <ExportButtons pos={shown.pos} orientation={orientation} lastMove={lastMove} pgn={pgn} />
        </section>

        <Chat lines={state.chat} muted={s.muteChat} onSend={text => send({ t: 'chat', text })} />
      </aside>
    </div>
  );
}

function Invite({ code }: { code: string }) {
  // A link only helps when this page is on a public address.
  // The Android app's own address means nothing on another device.
  if (!STANDALONE || 'LanChessApp' in window) return <p className="muted">They open LAN Chess, choose “Over the internet” and enter this code. Keep this app open: it runs the game.</p>;
  const link = `${location.origin}/#/online/${code}`;
  return (
    <>
      <ShareLink url={link} label="Or send them this link:" />
      <p className="muted">Keep this app open: your device runs the game.</p>
    </>
  );
}

/** Every finished game seen here is added to this device's own history. */
function useDeviceHistory(state: RoomState) {
  useEffect(() => {
    const { result, moves, players, options, initialFen } = state;
    if (state.status !== 'over' || !result || result.reason === 'aborted' || !moves.length) return;
    const pgn = gameToPgn(options.variant, initialFen, moves, {
      white: players.white?.name ?? '?', black: players.black?.name ?? '?', result, timeControl: options.timeControl,
      event: `${options.rated ? 'Rated' : 'Casual'} ${VARIANTS[options.variant].name} game`,
    });
    // The same finished game keeps the same id, so a refresh does not store it again.
    const id = `lan-${state.code}-${state.gameNumber}-${initialFen}-${moves.map(m => m.uci).join('')}`;
    try {
      saveDeviceGames(pgn, 'lan', options.rated, id);
    } catch (e) {
      console.warn((e as Error).message);
    }
  }, [state.status, state.gameNumber]);
}

function useGameSounds(state: RoomState) {
  const previous = useRef({ moves: state.moves.length, status: state.status, chat: state.chat.at(-1)?.at ?? 0 });
  useEffect(() => {
    const before = previous.current;
    const lastChat = state.chat.at(-1);
    if (state.moves.length > before.moves) soundForSan(state.moves.at(-1)!.san);
    if (state.status !== before.status) playSound(state.status === 'over' ? 'end' : 'start');
    if (lastChat && lastChat.at > before.chat && lastChat.role !== 'system' && !settings.get().muteChat) playSound('chat');
    previous.current = { moves: state.moves.length, status: state.status, chat: lastChat?.at ?? 0 };
  }, [state]);
}

function Chat({ lines, muted, onSend }: { lines: ChatLine[]; muted: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const visible = muted ? lines.filter(l => l.role === 'system') : lines;
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [visible.length]);
  return (
    <section className="card chat in-more">
      <div className="row spread">
        <strong>Chat</strong>
        <button onClick={() => setSetting('muteChat', !muted)}>{muted ? 'Unmute' : 'Mute'}</button>
      </div>
      <div className="chat-log" ref={log}>
        {visible.map((line, i) =>
          line.role === 'system' ? (
            <div key={i} className="system">{line.text}</div>
          ) : (
            <div key={i}><b>{line.from}{line.role === 'spectator' ? ' (watching)' : ''}:</b> {line.text}</div>
          ),
        )}
      </div>
      {!muted && (
        <>
          <div className="row wrap presets">
            {PRESET_MESSAGES.map(m => <button key={m} onClick={() => onSend(m)}>{m}</button>)}
          </div>
          <form
            className="row"
            onSubmit={e => {
              e.preventDefault();
              if (text.trim()) onSend(text.trim());
              setText('');
            }}
          >
            <input value={text} maxLength={MAX_CHAT} placeholder="Message" aria-label="Chat message" onChange={e => setText(e.target.value)} />
            <button>Send</button>
          </form>
        </>
      )}
    </section>
  );
}
