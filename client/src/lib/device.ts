// What the phone can do beyond a web page. The Android app offers these itself.
import { useEffect } from 'react';
import { settings, useSettings } from './settings';

interface App {
  keepAwake(on: boolean): void;
  share(name: string, base64: string, text: string): void;
}
export const app = () => (globalThis as { LanChessApp?: App }).LanChessApp;

const BUZZ = { move: 15, capture: 35, check: [35, 60, 35], end: [60, 60, 120], low: [120, 90, 120], wrong: 80 };

export function vibrate(sound: string) {
  const pattern = BUZZ[sound as keyof typeof BUZZ];
  // Browsers refuse to vibrate before the page has been touched.
  if (pattern && settings.get().vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern);
}

/** Stops the screen from sleeping while a game is on. */
export function useKeepAwake(playing: boolean) {
  const on = useSettings().keepAwake && playing;
  useEffect(() => {
    if (!on) return;
    const native = app();
    if (native) {
      native.keepAwake(true);
      return () => native.keepAwake(false);
    }
    let lock: WakeLockSentinel | undefined;
    let done = false;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      // Missing on plain http; refused on low battery. The game goes on either way.
      navigator.wakeLock?.request('screen').then(l => (done ? void l.release() : (lock = l))).catch(() => {});
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      done = true;
      void lock?.release();
      document.removeEventListener('visibilitychange', take);
    };
  }, [on]);
}
