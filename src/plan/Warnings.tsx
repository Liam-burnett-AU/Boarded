/** Important alerts, for a journey just planned or one saved earlier. */
import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { paragraphs } from '../alerts/match';
import type { Alert, AlertsResponse } from '../live/types';
import { localNow } from '../timetable/time';
import { importantFor } from './important';
import type { SavedJourney } from './saved';
import type { Journey, Leg } from './raptor';

/** Every alert is fetched and sifted on the phone, so no journey is sent anywhere. */
export function useAlerts(wanted: boolean, again: unknown): Alert[] | 'failed' | undefined {
  const [alerts, setAlerts] = useState<Alert[] | 'failed'>();
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    fetch('./api/seq/alerts')
      .then((r) => (r.ok ? (r.json() as Promise<AlertsResponse>) : Promise.reject(new Error(`Alerts ${r.status}`))))
      .then((r) => current && setAlerts(r.alerts))
      .catch(() => current && setAlerts('failed'));
    return () => {
      current = false;
    };
  }, [wanted, again]);
  return alerts;
}

/** What could spoil a saved journey over the next day. */
export function savedWarnings(alerts: Alert[] | 'failed' | undefined, saved: SavedJourney): Alert[] {
  if (!Array.isArray(alerts) || !saved.legs) return [];
  const { seconds, date } = localNow('Australia/Brisbane');
  const midnight = Date.parse(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}T00:00:00+10:00`) / 1000;
  const journey: Journey = {
    start: seconds,
    end: seconds + 86_400,
    legs: saved.legs.map(
      (l) => ({ kind: 'ride', routeId: l.routeId, type: l.type, stops: [l.from, l.to] }) as unknown as Leg,
    ),
  };
  const stations = new Map(saved.legs.flatMap((l) => [[l.from.id, l.from.station], [l.to.id, l.to.station]]));
  return importantFor(alerts, journey, midnight, (id) => stations.get(id));
}

export function Warnings({ alerts }: { alerts: Alert[] }) {
  return (
    <>
      {alerts.map((a) => (
        <article class="panel alert warning" key={a.id}>
          <h2>⚠ {a.title}</h2>
          <details>
            <summary>{tr("Details")}</summary>
            <p>{paragraphs(a.text)}</p>
            {a.url && (
              <p>
                <a href={a.url} target="_blank" rel="noopener">
                  {tr("Read on TransLink")}
                </a>
              </p>
            )}
          </details>
        </article>
      ))}
    </>
  );
}
