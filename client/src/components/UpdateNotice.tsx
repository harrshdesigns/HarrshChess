import { useEffect, useState } from 'react';
import { app } from '../lib/device';
import { useSettings } from '../lib/settings';

const REPO = 'harrshdesigns/HarrshChess';
// Only the installed apps go out of date; a web page is always the latest.
if (location.search.includes('app=windows')) sessionStorage.setItem('lanchess:windows', '1');
const installed = () => !!app() || !!sessionStorage.getItem('lanchess:windows');

const newer = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true }) > 0;

/** Says when a later release has been published on GitHub. */
export function UpdateNotice() {
  const { checkUpdates } = useSettings();
  const [latest, setLatest] = useState('');
  useEffect(() => {
    if (!checkUpdates || !installed()) return;
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`)
      .then(r => (r.ok ? r.json() : null))
      .then(release => {
        const version = String(release?.tag_name ?? '').replace(/^v/, '');
        if (version && newer(version, __APP_VERSION__)) setLatest(version);
      })
      // Offline: nothing to say.
      .catch(() => {});
  }, [checkUpdates]);
  if (!latest) return null;
  return (
    <p className="update-notice" role="status">
      <a href={`https://github.com/${REPO}/releases/latest`} target="_blank" rel="noreferrer">Version {latest} is available. Get it</a>
      <button onClick={() => setLatest('')}>Later</button>
    </p>
  );
}
