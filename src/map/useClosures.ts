/** Today's closures, rechecked while a map or list is open. */
import { useEffect, useState } from 'preact/hooks';
import type { Alert, AlertsResponse, RailMap } from '../live/types';
import { closures, type Closures } from './closures';
import { load } from './data';

const NONE: Closures = { places: new Set(), lines: new Set(), routes: new Set() };

export function useClosures(): Closures {
  const [shut, setShut] = useState(NONE);

  useEffect(() => {
    let current = true;
    let alerts: Alert[] = [];
    let last = '';
    async function refresh(fetchNew: boolean) {
      try {
        if (fetchNew) {
          const response = await fetch('./api/seq/alerts');
          if (response.ok) alerts = ((await response.json()) as AlertsResponse).alerts;
        }
        const rail = await load<RailMap>('rail.json').catch(() => undefined);
        const names = new Map((rail?.stations ?? []).map((s) => [s[4], s[0]]));
        const next = closures(alerts, Date.now() / 1000, names);
        const key = JSON.stringify([...next.places, '|', ...next.lines, '|', ...next.routes]);
        // the same answer keeps the same object, so maps are not repainted
        if (current && key !== last) {
          last = key;
          setShut(next);
        }
      } catch (error) {
        console.warn('Closures could not be checked', error);
      }
    }
    void refresh(true);
    let count = 0;
    // closures start and end on the minute, between fetches
    const timer = window.setInterval(() => void refresh(++count % 3 === 0), 60_000);
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, []);

  return shut;
}
