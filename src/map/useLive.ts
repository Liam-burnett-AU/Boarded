import { useEffect, useState } from 'preact/hooks';
import type { Counts, VehiclesResponse } from '../live/types';

export const POLL_MS = 12_000;

const PROBLEMS: Record<string, string> = {
  'no-timetable': 'Timetable data has not been published yet.',
  'feed-unavailable': 'TransLink live data is unavailable right now.',
};

export interface Live<T> {
  data: (T & { receivedAt: number }) | null;
  /** why the newest request failed, if it did */
  problem: string | null;
}

export type Vehicles = Live<VehiclesResponse>;

/** Asks the Worker for live data while the app is on screen. */
export function useLive<T>(query: string): Live<T> {
  const [state, setState] = useState<Live<T> & { query: string }>({ query, data: null, problem: null });

  useEffect(() => {
    let timer: number | undefined;
    let request: AbortController | undefined;

    async function poll() {
      request?.abort();
      request = new AbortController();
      window.clearTimeout(timer);
      const { signal } = request;
      try {
        const response = await fetch(`./api/seq/vehicles?${query}`, { signal });
        const body = await response.json();
        if (!response.ok) throw new Error(PROBLEMS[body.error] ?? 'Live positions are unavailable.');
        setState({ query, data: { ...body, receivedAt: Date.now() }, problem: null });
      } catch (error) {
        if (signal.aborted) return;
        const known = error instanceof Error && Object.values(PROBLEMS).includes(error.message);
        // keep the last vehicles on screen, but say they are old
        setState((old) => ({
          query,
          data: old.query === query ? old.data : null,
          problem: known ? (error as Error).message : 'Live positions are unavailable.',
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
  }, [query]);

  // never show one route's buses while another is loading
  return state.query === query ? state : { data: null, problem: null };
}

export const useTrains = () => useLive<VehiclesResponse>('mode=train');
export const useCounts = () => useLive<Counts>('mode=counts');
