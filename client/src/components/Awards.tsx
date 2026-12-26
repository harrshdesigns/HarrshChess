import { awards } from '../../../shared/training';
import { record } from '../lib/training';
import { Icon } from './Icon';

export function Awards({ player }: { player: string }) {
  const all = awards(record(player));
  return (
    <>
      <h2>Achievements · {all.filter(a => a.done).length} of {all.length}</h2>
      <div className="awards">
        {all.map(a => (
          <div key={a.name} className={`award${a.done ? ' done' : ''}`}>
            <Icon name={a.done ? 'trophy' : 'award'} size={26} />
            <b>{a.name}</b>
            <small>{a.what}</small>
            <progress value={a.have} max={a.need} aria-label={`${a.have} of ${a.need}`} />
          </div>
        ))}
      </div>
    </>
  );
}
