import { ChallengeNotice } from './components/ChallengeNotice';
import { UpdateNotice } from './components/UpdateNotice';
import { Welcome } from './components/Welcome';
import { showHindi } from './lib/hindi';
import { GlassMenu } from './components/GlassMenu';
import { TabBar } from './components/TabBar';
import { ThemeToggle } from './components/ThemeToggle';
import { ProfileFace, TitleTag } from './components/Profile';
import { cards } from './lib/profiles';
import { Icon } from './components/Icon';
import { useEffect, useState } from 'react';
import { useAssistLocked, useInfoPolling } from './lib/api';
import { clearHandoff, takePosition } from './lib/handoff';
import { MiniPlaceholder, miniWindow } from './lib/mini';
import { BOARD_THEMES, PIECE_SETS, pieceUrl, useSettings, WALLPAPERS } from './lib/settings';
import { Analysis } from './pages/Analysis';
import { Editor } from './pages/Editor';
import { History } from './pages/History';
import { Lessons } from './pages/Lessons';
import { Home } from './pages/Home';
import { Local } from './pages/Local';
import { Practice } from './pages/Practice';
import { Stats } from './pages/Stats';
import { Profiles } from './pages/Profiles';
import { Puzzles } from './pages/Puzzles';
import { Room } from './pages/Room';
import { SettingsPage } from './pages/SettingsPage';

const NAV = [
  ['', 'Play', 'home'], ['computer', 'Bots', 'cpu'], ['puzzles', 'Puzzles', 'puzzle'], ['practice', 'Openings', 'book'], ['lessons', 'Lessons', 'bulb'],
  ['analysis', 'Analysis', 'search'], ['local', 'Pass & play', 'users'], ['editor', 'Editor', 'edit'], ['history', 'History', 'history'],
  ['stats', 'Stats', 'chart'], ['profiles', 'Profile', 'award'], ['settings', 'Settings', 'settings'],
] as const;

const readHash = () => location.hash.replace(/^#\/?/, '');

function pieceCss(set: (typeof PIECE_SETS)[number]) {
  return (['white', 'black'] as const)
    .flatMap(color => ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'].map(role => `.cg-wrap piece.${role}.${color}{background-image:url('${pieceUrl(set, color, role)}')}`))
    .join('');
}

export function App() {
  const s = useSettings();
  const [path, setPath] = useState(readHash);
  const locked = useAssistLocked();
  useInfoPolling();

  useEffect(() => {
    const onHash = () => {
      clearHandoff(readHash().split('/')[0]!);
      setPath(readHash());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = s.theme;
    const [light, dark] = BOARD_THEMES[s.board];
    document.documentElement.style.setProperty('--sq-light', light);
    document.documentElement.style.setProperty('--sq-dark', dark);
  }, [s.theme, s.board]);

  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute('data-glass', s.glass);
    root.style.setProperty('--clear', `${s.glassClear}%`);
    root.style.setProperty('--blur', `${s.glassBlur}px`);
    root.style.setProperty('--wallpaper', WALLPAPERS[s.wallpaper] ?? WALLPAPERS.graphite);
  }, [s.glass, s.glassClear, s.glassBlur, s.wallpaper]);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-large', s.largeText);
    document.documentElement.toggleAttribute('data-contrast', s.highContrast);
    document.documentElement.lang = s.language;
  }, [s.largeText, s.highContrast, s.language]);

  useEffect(() => {
    if (s.language !== 'hi') return;
    const stop = showHindi();
    return () => {
      stop();
      // The English text comes back by drawing everything afresh.
      location.reload();
    };
  }, [s.language]);

  const mini = path.startsWith('mini/');
  const [page = '', arg, extra] = (mini ? path.slice('mini/'.length) : path).split('/');
  const popped = miniWindow.use();
  const card = cards.use()[s.name];
  const away = !mini && popped?.route.split('/', 2).join('/') === path.split('/', 2).join('/');
  const view = (() => {
    if (away) return <MiniPlaceholder />;
    switch (page) {
      case 'room':
      case 'online': return arg ? <Room key={`${page}-${arg}`} code={arg.toUpperCase()} watch={extra === 'watch'} online={page === 'online'} /> : <Home />;
      case 'local': return <Local key="local" computer={false} startPosition={takePosition()} />;
      case 'computer': return <Local key={`computer-${arg ?? ''}`} computer opponent={arg} startPosition={takePosition()} />;
      case 'analysis': return <Analysis />;
      case 'puzzles': return <Puzzles key={arg ?? ''} mode={arg} />;
      case 'lessons': return <Lessons />;
      case 'editor': return <Editor />;
      case 'practice': return <Practice />;
      case 'stats': return <Stats />;
      case 'history': return <History />;
      case 'profiles': return <Profiles />;
      case 'settings': return <SettingsPage />;
      default: return <Home startFen={takePosition()} />;
    }
  })();

  useEffect(() => void document.body.classList.toggle('mini', mini), [mini]);

  return (
    <>
      <style>{pieceCss(s.pieces)}</style>
      {!mini && (
        <header className={s.zen ? 'zen' : ''}>
          <a className="logo" href="#/"><img src="/pieces/cburnett/wN.svg" alt="" /> LAN Chess</a>
          <b className="page-title">{NAV.find(n => n[0] === page)?.[1] ?? 'LAN Chess'}</b>
          <nav>
            {NAV.map(([id, label, icon]) => (
              <a key={id} href={`#/${id}`} className={page === id ? 'active' : ''} title={label}><Icon name={icon} /><span>{label}</span></a>
            ))}
          </nav>
          <div className="nav-foot">
            {locked && <span className="badge locked" title="A live game: engine, hints and opening names are off">Live</span>}
            <a className="me" href="#/profiles" title="Your profile">
              <ProfileFace name={s.name || 'Guest'} size={28} />
              <TitleTag title={card?.title} />
              <span>{s.name || 'Guest'}</span>
            </a>
            <GlassMenu />
            <ThemeToggle />
          </div>
        </header>
      )}
      <main>{view}</main>
      {!mini && <UpdateNotice />}
      {!mini && <Welcome />}
      {!mini && <ChallengeNotice />}
      {!mini && <TabBar page={page} items={NAV} />}
    </>
  );
}
