import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { setSetting, useSettings, WALLPAPERS, type Settings } from '../lib/settings';
import { Icon } from './Icon';

/** The look of the glass: on or off, how see-through, how blurred and what shines through it. */
export function GlassControls() {
  const s = useSettings();
  return (
    <div className="glass-controls">
      <label className="check"><input type="checkbox" role="switch" checked={s.glass} onChange={e => setSetting('glass', e.target.checked)} /> Liquid glass</label>
      <label>
        Transparency: {s.glassClear}%
        <input type="range" min={10} max={90} step={5} value={s.glassClear} disabled={!s.glass} onChange={e => setSetting('glassClear', Number(e.target.value))} />
      </label>
      <label>
        Blur: {s.glassBlur} px
        <input type="range" min={0} max={48} step={2} value={s.glassBlur} disabled={!s.glass} onChange={e => setSetting('glassBlur', Number(e.target.value))} />
      </label>
      <div className="row wrap wallpapers" role="group" aria-label="Background">
        {(Object.keys(WALLPAPERS) as Settings['wallpaper'][]).map(name => (
          <button key={name} type="button" className={s.wallpaper === name ? 'active' : ''} aria-pressed={s.wallpaper === name} aria-label={`${name} background`} title={name}
            disabled={!s.glass} style={{ background: WALLPAPERS[name] }} onClick={() => setSetting('wallpaper', name)} />
        ))}
      </div>
    </div>
  );
}

/** A button that opens the glass controls. */
export function GlassMenu() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener('hashchange', close);
    return () => window.removeEventListener('hashchange', close);
  }, []);
  return (
    <>
      <button className="theme-toggle glass-button" title="Glass" aria-label="Glass" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="glass" /><span>Glass</span>
      </button>
      {/* Drawn on the page itself: inside the glass header a fixed panel would be trapped in it. */}
      {open && createPortal(
        <>
          <button className="glass-scrim" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="glass-menu" role="dialog" aria-label="Glass">
            <h3>Glass</h3>
            <GlassControls />
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
