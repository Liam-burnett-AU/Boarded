import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { lineName } from '../live/lines';
import { delayText } from '../live/motion';
import type { Vehicle } from '../live/types';
import { board, type BoardEntry } from '../timetable/board';
import { formatClock, localNow } from '../timetable/time';
import { load, loadReach, loadRoute } from './data';
import { reachable } from './journeys';
import { useClosures } from './useClosures';

export interface Station {
  id: string;
  name: string;
}

export type Highlight = ReturnType<typeof reachable>;

interface Props {
  station: Station;
  timeZone: string;
  vehicles: Vehicle[];
  onReach(highlight: Highlight): void;
  onPick(entry: BoardEntry): void;
}

const SHOWN_HOURS = 2;

export function StationPanel({ station, timeZone, vehicles, onReach, onPick }: Props) {
  const [departures, setDepartures] = useState<BoardEntry[] | 'failed'>();
  const [count, setCount] = useState<number>();
  const shut = useClosures();
  // a late train can still be coming after its timetabled time
  const [minute, setMinute] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setMinute((m) => m + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let current = true;
    const { date, seconds } = localNow(timeZone);
    board(load, station.id, date, seconds - 600, SHOWN_HOURS * 3600 + 600).then(
      (list) => current && setDepartures(list),
      () => current && setDepartures('failed'),
    );
    return () => {
      current = false;
    };
  }, [station.id, timeZone, minute]);

  useEffect(() => {
    let current = true;
    setCount(undefined);
    (async () => {
      const { date, seconds } = localNow(timeZone);
      const day = await board(load, station.id, date, seconds, 86_400);
      const ids = [...new Set(day.map((d) => d.routeId))];
      const [reach, ...files] = await Promise.all([loadReach(), ...ids.map(loadRoute)]);
      if (!current) return;
      const found = reachable(station.id, day, new Map(ids.map((id, i) => [id, files[i]!])), reach);
      setCount(found.stations.size);
      onReach(found);
    })().catch((error: unknown) => console.warn('Destinations are unavailable', error));
    return () => {
      current = false;
    };
  }, [station.id, timeZone]);

  const now = localNow(timeZone).seconds;
  const coming = Array.isArray(departures)
    ? departures
        .map((d) => {
          const vehicle = vehicles.find((v) => v.tripId === d.tripId);
          const delay = vehicle?.next?.delay ?? null;
          return { ...d, vehicle, delay, expected: d.time + (delay ?? 0) };
        })
        .filter((d) => d.expected >= now - 30)
        .slice(0, 20)
    : [];

  return (
    <>
      <h2>{station.name}</h2>
      {shut.places.has(station.id) && <p class="shut">{tr("✕ This station is closed. Check Alerts.")}</p>}
      <p class="secondary">
        {count === undefined
          ? tr("Finding where you can go…")
          : tr("{0} stations without changing trains, highlighted on the map.", count)}
      </p>
      {departures === undefined && <p class="secondary">{tr("Loading departures…")}</p>}
      {departures === 'failed' && <p class="note">{tr("Departures could not be loaded. Check your connection.")}</p>}
      {Array.isArray(departures) && !coming.length && (
        <p class="secondary">{tr("No trains leave in the next {0} hours.", SHOWN_HOURS)}</p>
      )}
      <ul class="departures">
        {coming.map((d) => (
          <li key={d.tripId}>
            <button type="button" onClick={() => onPick(d)}>
              <strong class="when">{formatClock(d.expected)}</strong>
              <span>
                <strong>{d.headsign.replace(/ station$/i, '')}</strong>
                <span class="secondary">
                  {lineName(d.routeId)}
                  {d.platform && `, platform ${d.platform}`}
                </span>
                <span class={d.delay !== null && d.delay >= 60 ? 'note' : 'secondary'}>
                  {d.vehicle ? tr("{0}. Show train", delayText(d.delay)) : tr("Timetable only. Show stops")}
                </span>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
