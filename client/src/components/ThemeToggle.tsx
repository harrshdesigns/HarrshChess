import { setSetting, useSettings } from '../lib/settings';
import { Icon } from './Icon';

export function ThemeToggle() {
  const { theme } = useSettings();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button className="theme-toggle" title={`Switch to ${next} mode`} aria-label={`Switch to ${next} mode`} onClick={() => setSetting('theme', next)}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
      <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
    </button>
  );
}
