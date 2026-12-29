/**
 * One guess at a time, kept outside any screen so it can start when the app
 * opens. Location stays on the phone.
 */
import { tr } from '../i18n/index.ts';
import { useEffect, useState } from 'preact/hooks';
import type { Vehicle, VehiclesResponse } from '../live/types';
import { activeTrip } from '../trips/store';
import { analyse, type Analysis } from './analyse';
import type { Candidate, Sample } from './score';

export const SECONDS = 60;
export const EARLIEST = 25;
const EVERY = 8_000;
const MODES: Candidate['mode'][] = ['train', 'bus', 'tram', 'ferry'];
/** coming back to the app after this long starts a new guess */
const AGAIN_AFTER = 10 * 60_000;

export interface Seen {
  mode: Candidate['mode'];
  latest: Vehicle;
  reports: { t: number; lat: number; lon: number }[];
}

export interface Collected {
  samples: Sample[];
  vehicles: Map<string, Seen>;
}

export interface Session {
  phase: 'idle' | 'watching' | 'thinking' | 'done';
  elapsed: number;
  latest: Sample | undefined;
  problem: string;
  data: Collected;
  result: Analysis | undefined;
  failed: boolean;
  /** when the result was worked out, in seconds */
  at: number;
}

const empty = (): Collected => ({ samples: [], vehicles: new Map() });
let state: Session = {
  phase: 'idle', elapsed: 0, latest: undefined, problem: '', data: empty(), result: undefined, failed: false, at: 0,
};
const listeners = new Set<() => void>();
let stop: (() => void) | undefined;
let finishedAt = 0;

function set(change: Partial<Session>) {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

export function useGuess(): Session {
  const [, setCount] = useState(0);
  useEffect(() => {
    const listener = () => setCount((n) => n + 1);
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);
  return state;
}

export function cancelGuess() {
  stop?.();
  stop = undefined;
  set({ phase: 'idle', result: undefined });
}

export function startGuess() {
  stop?.();
  const data = empty();
  // everything is reset at once, so no screen can see the last run's clock
  set({ phase: 'watching', elapsed: 0, latest: undefined, problem: '', data, result: undefined, failed: false });
  const started = Date.now();
  let over = false;
  let looking = false;

  const watch = navigator.geolocation?.watchPosition(
    ({ coords, timestamp }) => {
      if (over) return;
      const sample = { t: timestamp / 1000, lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy };
      data.samples.push(sample);
      set({ latest: sample, problem: '' });
    },
    (error) => set({ problem: error.code === 1 ? tr("Location is turned off for Boarded.") : tr("No GPS signal just now.") }),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
  );
  if (watch === undefined) set({ problem: tr("This device cannot give its location.") });

  async function poll() {
    await Promise.all(
      MODES.map(async (mode) => {
        try {
          const response = await fetch(`./api/seq/vehicles?mode=${mode}`);
          if (!response.ok) return;
          const body: VehiclesResponse = await response.json();
          if (over) return;
          for (const v of body.vehicles) {
            let seen = data.vehicles.get(v.tripId);
            if (!seen) data.vehicles.set(v.tripId, (seen = { mode, latest: v, reports: [] }));
            const last = seen.reports[seen.reports.length - 1];
            if (last && v.time <= last.t) continue;
            seen.latest = v;
            seen.reports.push({ t: v.time, lat: v.lat, lon: v.lon });
          }
        } catch {
          // the next round may get through
        }
      }),
    );
  }

  function end() {
    over = true;
    if (watch !== undefined) navigator.geolocation.clearWatch(watch);
    window.clearInterval(polling);
    window.clearInterval(clock);
  }

  /** Stops early when the answer is already clear. */
  async function look(final: boolean) {
    if (over || looking) return;
    looking = true;
    if (final) set({ phase: 'thinking' });
    const now = Date.now() / 1000;
    try {
      const result = await analyse(data, now);
      if (!over && (final || result.verdict === 'strong')) {
        end();
        finishedAt = Date.now();
        set({ phase: 'done', result, at: now });
      }
    } catch (error) {
      console.warn(error);
      if (!over && final) {
        end();
        finishedAt = Date.now();
        set({ phase: 'done', failed: true, at: now });
      }
    } finally {
      looking = false;
    }
  }

  void poll();
  const polling = window.setInterval(poll, EVERY);
  const clock = window.setInterval(() => {
    const elapsed = Math.round((Date.now() - started) / 1000);
    set({ elapsed });
    if (elapsed >= SECONDS) void look(true);
    else if (elapsed >= EARLIEST && elapsed % 8 === 0) void look(false);
  }, 1000);

  stop = () => end();
  finishNow = () => void look(true);
}

export let finishNow = () => {};

/**
 * Starts a guess when the app opens or comes back, but only for someone who has
 * already let the app use their location, and is not on a recorded trip.
 */
export function guessOnOpen(): () => void {
  const maybe = () => {
    if (document.hidden || !localStorage.getItem('boarded:nearby')) return;
    if (state.phase === 'watching' || state.phase === 'thinking') return;
    if (finishedAt && Date.now() - finishedAt < AGAIN_AFTER) return;
    activeTrip().then((trip) => !trip && startGuess(), () => {});
  };
  maybe();
  document.addEventListener('visibilitychange', maybe);
  return () => document.removeEventListener('visibilitychange', maybe);
}
