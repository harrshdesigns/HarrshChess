import { useEffect, useState } from 'react';
import { describeTimeControl } from '../../../shared/clock';
import type { OpenRoom } from '../../../shared/protocol';
import { VARIANTS } from '../../../shared/variants';
import { api, serverInfo } from '../lib/api';
import { discardHosted, hostedRooms } from '../lib/online';
import { savedTokens } from '../lib/room';
import { STANDALONE } from '../lib/standalone';
import { navigate, plural } from '../lib/ui';
import { ConfirmButton } from './Common';

type Listed = OpenRoom & { online: boolean };

/** Games that were left unfinished and can be picked up again. */
export function OpenGames() {
  const info = serverInfo.use();
  const [rooms, setRooms] = useState<Listed[]>([]);
  const reload = async () => {
    const lan = STANDALONE ? [] : await api.openRooms(savedTokens()).catch(() => []);
    setRooms([...hostedRooms().map(r => ({ ...r, online: true })), ...lan.map(r => ({ ...r, online: false }))]);
  };
  useEffect(() => {
    void reload();
    const timer = setInterval(() => void reload(), 3000);
    return () => clearInterval(timer);
  }, []);
  const discard = async (r: Listed) => {
    if (r.online) discardHosted(r.code);
    else await api.discardRoom(r.code).catch(() => {});
    await reload();
  };
  if (!rooms.length) return null;
  return (
    <section className="card open-games" data-testid="open-games">
      <h2>Unfinished games</h2>
      {rooms.map(r => (
        <div className="open-game" key={`${r.online}-${r.code}`}>
          <div>
            <strong>{r.white ?? 'Waiting…'} vs {r.black ?? 'Waiting…'}</strong>
            <div className="muted">
              <span className="room-code">{r.code}</span> · {r.online && 'online · '} {VARIANTS[r.variant].name} · {describeTimeControl(r.timeControl)} ·{' '}
              {r.status === 'waiting' ? 'waiting for an opponent' : `${plural(Math.ceil(r.plies / 2), 'move')}`}
            </div>
          </div>
          <div className="row">
            <button className="primary" onClick={() => navigate(`/${r.online ? 'online' : 'room'}/${r.code}`)}>{r.you || r.status === 'waiting' ? 'Resume' : 'Open'}</button>
            {(r.online || (info?.isHost && !r.connected)) && <ConfirmButton onConfirm={() => void discard(r)}>Delete</ConfirmButton>}
          </div>
        </div>
      ))}
      <p className="muted">Both players need to be back before a paused clock runs again. On a new browser, join with the room code and your old name to get your seat back.</p>
    </section>
  );
}
