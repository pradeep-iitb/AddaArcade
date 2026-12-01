/** Keep the host's screen awake while a room is open (Screen Wake Lock API, where supported). */
let sentinel: WakeLockSentinel | null = null;
let wanted = false;

async function request(): Promise<void> {
  if (!wanted || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => {
      sentinel = null;
    });
  } catch {
    /* denied (battery saver, not visible): ignore */
  }
}

function onVisibility(): void {
  if (document.visibilityState === 'visible' && wanted && !sentinel) void request();
}

export async function acquireWakeLock(): Promise<void> {
  wanted = true;
  document.addEventListener('visibilitychange', onVisibility);
  await request();
}

export function releaseWakeLock(): void {
  wanted = false;
  document.removeEventListener('visibilitychange', onVisibility);
  void sentinel?.release().catch(() => {});
  sentinel = null;
}

export function wakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}
