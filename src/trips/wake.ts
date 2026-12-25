/** Keeps the screen on during a trip, if asked. It uses more battery. */
import { useEffect, useState } from 'preact/hooks';

interface Lock {
  release(): Promise<void>;
}
type WakeLock = { request(type: 'screen'): Promise<Lock> };

export function useWakeLock() {
  const [wanted, setWanted] = useState(false);
  const [refused, setRefused] = useState(false);
  const api = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;

  useEffect(() => {
    if (!wanted || !api) return;
    let lock: Lock | undefined;
    let stopped = false;
    const hold = () => {
      if (document.hidden) return;
      api.request('screen').then(
        (held) => {
          if (stopped) void held.release();
          else lock = held;
        },
        () => !stopped && (setRefused(true), setWanted(false)),
      );
    };
    hold();
    // the phone drops the lock whenever the app is hidden
    document.addEventListener('visibilitychange', hold);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', hold);
      lock?.release().catch(() => {});
    };
  }, [wanted]);

  return { supported: Boolean(api), wanted, setWanted, refused };
}
