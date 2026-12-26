import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { settings } from './lib/settings';
import { STANDALONE } from './lib/standalone';

// Before the first paint, so the wrong theme never flashes.
document.documentElement.dataset.theme = settings.get().theme;

createRoot(document.getElementById('root')!).render(<App />);

// Offline use of the installed website. Not on the LAN server: cached engine files would get round fair play.
// The Android app already holds every file, so only the website keeps an offline copy.
if (STANDALONE && import.meta.env.PROD && 'serviceWorker' in navigator && !('LanChessApp' in window)) void navigator.serviceWorker.register('/sw.js');
