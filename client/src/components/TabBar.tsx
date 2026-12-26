import { useEffect, useState } from 'react';
import { Icon, type IconName } from './Icon';

const TABS: [string, string, IconName][] = [['', 'Play', 'home'], ['computer', 'Bots', 'cpu'], ['puzzles', 'Puzzles', 'puzzle'], ['profiles', 'Profile', 'award']];

/** The phone's navigation: four places at the bottom of the screen and everything else under Menu. */
export function TabBar({ page, items }: { page: string; items: readonly (readonly [string, string, IconName])[] }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [page]);
  return (
    <>
      {open && <button className="phone-backdrop" aria-label="Close menu" onClick={() => setOpen(false)} />}
      {open && (
        <div className="menu-sheet">
          {items.filter(([id]) => !TABS.some(t => t[0] === id)).map(([id, label, icon]) => (
            <a key={id} href={`#/${id}`} className={page === id ? 'active' : ''} onClick={() => setOpen(false)}><Icon name={icon} size={26} />{label}</a>
          ))}
        </div>
      )}
      <div className="tab-bar">
        {TABS.map(([id, label, icon]) => (
          <a key={id} href={`#/${id}`} className={!open && page === id ? 'active' : ''}><Icon name={icon} size={24} />{label}</a>
        ))}
        <button aria-pressed={open} className={open || !TABS.some(t => t[0] === page) ? 'active' : ''} onClick={() => setOpen(!open)}><Icon name="zen" size={24} />Menu</button>
      </div>
    </>
  );
}
