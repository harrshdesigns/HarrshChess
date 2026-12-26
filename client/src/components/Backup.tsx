import { useState } from 'react';
import { makeBackup, readBackup, restore } from '../lib/backup';
import { download } from '../lib/ui';
import { Icon } from './Icon';

export function Backup() {
  const [message, setMessage] = useState('');
  const load = async (file: File) => {
    try {
      const data = readBackup(await file.text());
      if (!window.confirm('Add the games, profiles and puzzles from this file, and use its settings?')) return;
      restore(data);
      location.reload();
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  return (
    <div className="backup">
      <h3>Backup</h3>
      <p className="muted">Profiles, ratings, crowns, games, puzzles and settings in one file, to keep safe or move to another device.</p>
      <button type="button" onClick={() => download(`lanchess-backup-${new Date().toISOString().slice(0, 10)}.json`, new Blob([makeBackup()], { type: 'application/json' }))}>
        <Icon name="download" /> Save backup
      </button>
      <label>
        Restore from a file
        <input type="file" accept="application/json,.json" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void load(file); }} />
      </label>
      {message && <p className="warn" role="alert">{message}</p>}
    </div>
  );
}
