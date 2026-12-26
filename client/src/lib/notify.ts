// A system notification for when a challenge arrives and the app is not on screen.
interface App {
  askToNotify?(): void;
  notify?(title: string, body: string): void;
  stayReachable?(on: boolean): void;
}
const app = () => (globalThis as { LanChessApp?: App }).LanChessApp;

export function askToNotify(): void {
  if (app()) app()!.askToNotify?.();
  else if ('Notification' in globalThis && Notification.permission === 'default') void Notification.requestPermission();
}

/** The Android app keeps running in the background while anyone may need to reach it: a room, or challenges. */
const reasons = new Set<string>();
export function holdAwake(reason: string, on: boolean): void {
  if (on) reasons.add(reason);
  else reasons.delete(reason);
  app()?.stayReachable?.(reasons.size > 0);
}

export async function notify(title: string, body: string): Promise<void> {
  if (!document.hidden) return;
  if (app()) return app()!.notify?.(title, body);
  if (!('Notification' in globalThis) || Notification.permission !== 'granted') return;
  try {
    // Phones only allow notifications from the service worker.
    const worker = await navigator.serviceWorker?.getRegistration();
    if (worker) await worker.showNotification(title, { body, tag: 'challenge', icon: '/icons/icon-192.png' });
    else new Notification(title, { body, tag: 'challenge' });
  } catch {
    // Notifications unavailable: the popup is still there on return.
  }
}
