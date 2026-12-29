import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { isNow, labelsOf, startsAt, tidy } from '../alerts/match';
import type { Reach } from '../live/types';
import { load } from '../map/data';
import { useAlerts } from '../plan/Warnings';
import type { Trip } from '../trips/model';
import { homeAlerts } from './alerts';
import { ZONE } from './useDepartures';

const SHOWN = 3;

function followed(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem('boarded:routes') ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((r): r is string => typeof r === 'string') : [];
  } catch {
    return [];
  }
}

export function HomeAlerts({ trips, stopIds }: { trips: Trip[]; stopIds: string[] }) {
  const [minute, setMinute] = useState(0);
  const [stations, setStations] = useState<Reach['stops']>({});
  const routes = new Set([...followed(), ...trips.map((t) => t.routeName)].map(tidy));
  // nothing saved or ridden yet: no need to ask
  const alerts = useAlerts(routes.size > 0 || stopIds.length > 0, minute);

  useEffect(() => {
    const timer = window.setInterval(() => !document.hidden && setMinute((m) => m + 1), 120_000);
    return () => window.clearInterval(timer);
  }, []);
  // closures name the station, while a saved stop is its platforms
  useEffect(() => {
    if (stopIds.length) load<Reach>('reach.json').then((r) => setStations(r.stops), () => {});
  }, [stopIds.join()]);

  if (!Array.isArray(alerts)) return null;
  const mine = new Set(stopIds.flatMap((id) => [id, stations[id]?.[0] ?? id]));
  const now = Math.floor(Date.now() / 1000);
  const list = homeAlerts(alerts, routes, mine, now);
  if (!list.length) return null;

  const day = (seconds: number) =>
    new Intl.DateTimeFormat('en-AU', { timeZone: ZONE, weekday: 'short', day: 'numeric', month: 'short' })
      .format(seconds * 1000);

  return (
    <section class="home-alerts" aria-label={tr("Alerts for your stops and routes")}>
      {list.slice(0, SHOWN).map((a) => (
        <a class="alert-line" href="#/alerts" key={a.id}>
          <span class="times-line">
            <span class="keys">
              {a.stops.some((stop) => mine.has(stop)) && <span class="route-tag">{tr("Your stop")}</span>}
              {labelsOf(a).slice(0, 4).map((label) => (
                <span class="route-tag">{label}</span>
              ))}
            </span>
            <span class={isNow(a, now) ? 'note' : 'secondary'}>
              {isNow(a, now) ? tr("Now") : tr("From {0}", day(startsAt(a, now)))}
            </span>
          </span>
          <strong>⚠ {a.title}</strong>
        </a>
      ))}
      {list.length > SHOWN && (
        <a class="row" href="#/alerts">
          {tr("{0} more on Alerts ", list.length - SHOWN)} <span aria-hidden="true">›</span>
        </a>
      )}
    </section>
  );
}
