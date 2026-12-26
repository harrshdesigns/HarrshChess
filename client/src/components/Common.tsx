import { ShareButton } from './ShareButton';
import { Icon } from './Icon';
import type { Position } from 'chessops/chess';
import type { Color } from 'chessops/types';
import { useState } from 'react';
import { fenOf } from '../../../shared/game';
import { exportBoardImage } from '../lib/boardImage';
import { setSetting, useSettings } from '../lib/settings';
import { copyText, download, toggleFullscreen } from '../lib/ui';

/** A button that needs a second click within three seconds. */
export function ConfirmButton({ onConfirm, children, className = '', ...rest }: { onConfirm: () => void } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const [armed, setArmed] = useState(false);
  return (
    <button
      {...rest}
      type="button"
      className={`${className}${armed ? ' danger' : ''}`}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
          setTimeout(() => setArmed(false), 3000);
        }
      }}
    >
      {armed ? 'Sure?' : children}
    </button>
  );
}

export function CopyButton({ text, children }: { text: string | (() => string); children: React.ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(typeof text === 'function' ? text() : text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }
      }}
    >
      {done ? 'Copied' : children}
    </button>
  );
}

export function ViewToggles({ onFlip }: { onFlip: () => void }) {
  const s = useSettings();
  return (
    <div className="row wrap view-toggles">
      <button className="icon-button" onClick={onFlip} title="Flip board (f)" aria-label="Flip"><Icon name="flip" /></button>
      <button className="icon-button" onClick={toggleFullscreen} title="Fullscreen" aria-label="Fullscreen"><Icon name="maximize" /></button>
      <button className={`icon-button${s.zen ? ' active' : ''}`} onClick={() => setSetting('zen', !s.zen)} title="Zen mode" aria-label="Zen"><Icon name="zen" /></button>
      <button className={`icon-button${s.blindfold ? ' active' : ''}`} onClick={() => setSetting('blindfold', !s.blindfold)} title="Blindfold" aria-label="Blindfold"><Icon name="eyeOff" /></button>
      <button className="icon-button" onClick={() => setSetting('sound', !s.sound)} title="Sound" aria-label="Sound"><Icon name={s.sound ? 'volume' : 'mute'} /></button>
    </div>
  );
}

export function ExportButtons({ pos, orientation, lastMove, pgn }: {
  pos: Position;
  orientation: Color;
  lastMove?: string;
  pgn: () => string;
}) {
  return (
    <div className="row wrap">
      <CopyButton text={() => fenOf(pos)}>Copy FEN</CopyButton>
      <CopyButton text={pgn}>Copy PGN</CopyButton>
      <button onClick={() => download('game.pgn', pgn())}>Save PGN</button>
      <button onClick={() => void exportBoardImage(pos, orientation, lastMove)}>Board image</button>
      <ShareButton pos={pos} orientation={orientation} lastMove={lastMove} pgn={pgn} />
    </div>
  );
}
