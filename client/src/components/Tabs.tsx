import { useState } from 'react';

/**
 * On a phone a long page is split into tabs and shows one at a time; a wider screen shows everything.
 * `off(id)` goes into the class name of whatever belongs to that tab.
 */
export function useTabs<T extends string>(tabs: readonly (readonly [T, string])[]) {
  const [tab, setTab] = useState<T>(tabs[0]![0]);
  const bar = (
    <div className="phone-tabs" role="tablist">
      {tabs.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
      ))}
    </div>
  );
  return { tab, setTab, bar, off: (id: T) => (tab === id ? '' : ' off-tab') };
}
