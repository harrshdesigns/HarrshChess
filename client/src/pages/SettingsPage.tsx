import { NameInput } from '../components/Setup';
import { BOARD_THEMES, PIECE_SETS, pieceUrl, setSetting, useSettings, type Settings } from '../lib/settings';
import { playSound } from '../lib/sounds';

const TOGGLES: [keyof Settings, string][] = [
  ['sound', 'Sounds'],
  ['coordinates', 'Board coordinates'],
  ['showDests', 'Show legal moves as dots'],
  ['premove', 'Premoves'],
  ['autoQueen', 'Always promote to a queen'],
  ['confirmMove', 'Confirm each move before sending'],
  ['keyboardInput', 'Keyboard move input box'],
  ['autoFlip', 'Flip board after each move in pass and play'],
  ['blindfold', 'Blindfold mode (pieces hidden)'],
  ['zen', 'Zen mode (hide side panels)'],
  ['muteChat', 'Mute chat'],
];

export function SettingsPage() {
  const s = useSettings();
  return (
    <div className="page narrow">
      <section className="card">
        <h2>Settings</h2>
        <p className="muted">Saved in this browser.</p>
        <NameInput value={s.name} onChange={v => setSetting('name', v)} />
        <label>
          Appearance
          <select value={s.theme} onChange={e => setSetting('theme', e.target.value as Settings['theme'])}>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </label>
        <label>Board</label>
        <div className="row wrap">
          {(Object.keys(BOARD_THEMES) as Settings['board'][]).map(name => (
            <button key={name} className={`swatch-board${s.board === name ? ' active' : ''}`} title={name} aria-label={`${name} board`}
              style={{ background: `repeating-conic-gradient(${BOARD_THEMES[name][1]} 0 25%, ${BOARD_THEMES[name][0]} 0 50%)` }}
              onClick={() => setSetting('board', name)} />
          ))}
        </div>
        <label>Pieces</label>
        <div className="row wrap">
          {PIECE_SETS.map(set => (
            <button key={set} className={`pocket-piece${s.pieces === set ? ' active' : ''}`} title={set} onClick={() => setSetting('pieces', set)}>
              <img src={pieceUrl(set, 'white', 'knight')} alt={set} />
              <span>{set}</span>
            </button>
          ))}
        </div>
        <label>
          Animation speed
          <select value={s.animation} onChange={e => setSetting('animation', Number(e.target.value))}>
            <option value={0}>Off</option><option value={100}>Fast</option><option value={200}>Normal</option><option value={450}>Slow</option>
          </select>
        </label>
        {TOGGLES.map(([key, label]) => (
          <label key={key} className="check">
            <input type="checkbox" checked={s[key] as boolean} onChange={e => { setSetting(key, e.target.checked as never); if (key === 'sound') playSound('move'); }} />
            {label}
          </label>
        ))}
      </section>
    </div>
  );
}
