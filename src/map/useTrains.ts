import { useEffect, useState } from 'preact/hooks';
import type { VehiclesResponse } from '../live/types';

export const POLL_MS = 12_000;

export interface Trains {
  data: (VehiclesResponse & { receivedAt: number }) | null;
  /** why the newest request failed, if it did */
  problem: string | null;
}

const PROBLEMS: Record<string, string> = {
  'no-timetable': 'Timetable data has not been published yet.',
  'feed-unavailable': 'TransLink live data is unavailable right now.',
};

/** Asks for live trains while the app is on screen. */
export function useTrains(): Trains {
  const [state, setState] = useState<Trains>({ data: null, problem: null });

  useEffect(() => {
    let timer: number | undefined;
    let request: AbortController | undefined;

    async function poll() {
      request?.abort();
      request = new AbortController();
      window.clearTimeout(timer);
      const { signal } = request;
      try {
        const response = await fetch('./api/seq/vehicles?mode=train', { signal });
        const body = await response.json();
        if (!response.ok) throw new Error(PROBLEMS[body.error] ?? 'Live trains are unavailable.');
        setState({ data: { ...body, receivedAt: Date.now() }, problem: null });
      } catch (error) {
        if (signal.aborted) return;
        const known = error instanceof Error && Object.values(PROBLEMS).includes(error.message);
        // keep the last trains on screen, but say they are old
        setState((old) => ({
          ...old,
          problem: known ? (error as Error).message : 'Live trains are unavailable.',
        }));
      }
      if (!signal.aborted) timer = window.setTimeout(poll, POLL_MS);
    }

    const onVisibility = () => {
      if (document.hidden) {
        request?.abort();
        window.clearTimeout(timer);
      } else void poll();
    };
    document.addEventListener('visibilitychange', onVisibility);
    onVisibility();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      request?.abort();
      window.clearTimeout(timer);
    };
  }, []);

  return state;
}
