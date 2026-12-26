import { useState } from 'react';
import { BOARD_THEMES, setSetting, useSettings, type Settings } from '../lib/settings';
import { readLocal, writeLocal } from '../lib/store';
import { NameInput } from './Setup';

/** Asked once, on a device that has never run the app. */
const firstRun = !readLocal('lanchess:welcomed', false) && readLocal('lanchess:settings', null) === null;

const TOUR: [string, string][] = [
  ['Play', 'Join a friend with a room code, or take on one of 16 bots and collect their crowns.'],
  ['Train', 'The daily puzzle, puzzle rush, lessons, endgames and your own mistakes are under Puzzles and Lessons.'],
  ['Make it yours', 'Glass, boards, pieces, language and larger text are in Settings. Save a backup there too.'],
];

export function Welcome() {
  const s = useSettings();
  const [step, setStep] = useState(firstRun ? 0 : -1);
  if (step < 0) return null;
  const close = () => {
    writeLocal('lanchess:welcomed', true);
    setStep(-1);
  };
  const last = step === TOUR.length;
  return (
    <div className="welcome">
      <div className="card" role="dialog" aria-label="Welcome">
        <h2>{step === 0 ? 'Welcome to LAN Chess' : TOUR[step - 1]![0]}</h2>
        {step === 0 ? (
          <>
            <NameInput value={s.name} onChange={v => setSetting('name', v)} />
            <label>
              Language
              <select value={s.language} onChange={e => setSetting('language', e.target.value as Settings['language'])}>
                <option value="en">English</option>
                <option value="hi">हिन्दी</option>
              </select>
            </label>
            <label>Board</label>
            <div className="row wrap">
              {(Object.keys(BOARD_THEMES) as Settings['board'][]).map(name => (
                <button key={name} type="button" className={`swatch-board${s.board === name ? ' active' : ''}`} aria-label={`${name} board`}
                  style={{ background: `repeating-conic-gradient(${BOARD_THEMES[name][1]} 0 25%, ${BOARD_THEMES[name][0]} 0 50%)` }}
                  onClick={() => setSetting('board', name)} />
              ))}
            </div>
          </>
        ) : <p>{TOUR[step - 1]![1]}</p>}
        <div className="row spread">
          <button onClick={close}>Skip</button>
          <button className="primary" onClick={() => (last ? close() : setStep(step + 1))}>{last ? 'Start playing' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}
