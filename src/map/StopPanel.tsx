import { useEffect, useState } from 'preact/hooks';
import { board, type BoardEntry } from '../timetable/board';
import { formatClock, localNow } from '../timetable/time';
import { load } from './data';

interface Props {
  stopId: string;
  name: string;
  /** only this route's times, when one is being viewed */
  routeId?: string | undefined;
  /** route id to number */
  numbers: Map<string, string>;
  /** routes that call here */
  served?: string[] | undefined;
  timeZone: string;
}

/** The next scheduled times at a bus stop. */
export function StopPanel({ stopId, name, routeId, numbers, served, timeZone }: Props) {
  const [times, setTimes] = useState<BoardEntry[] | 'failed'>();

  useEffect(() => {
    let current = true;
    setTimes(undefined);
    const { date, seconds } = localNow(timeZone);
    board(load, stopId, date, seconds, 6 * 3600).then(
      (list) =>
        current && setTimes(list.filter((d) => !routeId || d.routeId === routeId).slice(0, routeId ? 8 : 20)),
      () => current && setTimes('failed'),
    );
    return () => {
      current = false;
    };
  }, [stopId, routeId, timeZone]);

  return (
    <>
      <h2>{name}</h2>
      <p class="secondary">
        {routeId
          ? `Route ${numbers.get(routeId) ?? ''}. `
          : served?.length
            ? `Routes ${served.join(', ')}. `
            : ''}
        Timetable times.
      </p>
      {times === undefined && <p class="secondary">Loading times…</p>}
      {times === 'failed' && <p class="note">Times could not be loaded. Check your connection.</p>}
      {Array.isArray(times) && !times.length && <p class="secondary">No more in the next 6 hours.</p>}
      {Array.isArray(times) && (
        <ol class="stops">
          {times.map((d) => (
            <li key={d.tripId}>
              <strong class="when">{numbers.get(d.routeId)}</strong>
              <span>
                <strong>{d.headsign}</strong>
              </span>
              <strong class="when">{formatClock(d.time)}</strong>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
