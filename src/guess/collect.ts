/** Watches the phone and every live vehicle for a while. Nothing is sent from the phone. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Vehicle, VehiclesResponse } from '../live/types';
import type { Candidate, Sample } from './score';

export const SECONDS = 75;
const EVERY = 10_000;
const MODES: Candidate['mode'][] = ['train', 'bus', 'tram', 'ferry'];

export interface Seen {
  mode: Candidate['mode'];
  latest: Vehicle;
  reports: { t: number; lat: number; lon: number }[];
}

export interface Collected {
  samples: Sample[];
  vehicles: Map<string, Seen>;
}

export function useCollect(running: boolean) {
  const data = useRef<Collected>({ samples: [], vehicles: new Map() });
  const [elapsed, setElapsed] = useState(0);
  const [latest, setLatest] = useState<Sample>();
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!running) return;
    data.current = { samples: [], vehicles: new Map() };
    setElapsed(0);
    setLatest(undefined);
    setProblem('');
    let stopped = false;
    const started = Date.now();

    const watch = navigator.geolocation?.watchPosition(
      ({ coords, timestamp }) => {
        const sample = { t: timestamp / 1000, lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy };
        data.current.samples.push(sample);
        setLatest(sample);
        setProblem('');
      },
      (error) => setProblem(error.code === 1 ? 'Location is turned off for Boarded.' : 'No GPS signal just now.'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    if (watch === undefined) setProblem('This device cannot give its location.');

    async function poll() {
      await Promise.all(
        MODES.map(async (mode) => {
          try {
            const response = await fetch(`./api/seq/vehicles?mode=${mode}`);
            if (!response.ok) return;
            const body: VehiclesResponse = await response.json();
            if (stopped) return;
            for (const v of body.vehicles) {
              let seen = data.current.vehicles.get(v.tripId);
              if (!seen) data.current.vehicles.set(v.tripId, (seen = { mode, latest: v, reports: [] }));
              seen.latest = v;
              if (seen.reports[seen.reports.length - 1]?.t !== v.time) {
                seen.reports.push({ t: v.time, lat: v.lat, lon: v.lon });
              }
            }
          } catch {
            // the next round may get through
          }
        }),
      );
    }
    void poll();
    const polling = window.setInterval(poll, EVERY);
    const clock = window.setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);

    return () => {
      stopped = true;
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      window.clearInterval(polling);
      window.clearInterval(clock);
    };
  }, [running]);

  return { data, elapsed, latest, problem };
}
