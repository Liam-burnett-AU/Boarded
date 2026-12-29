import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { BoardButton } from '../trips/BoardButton';
import { delayText } from '../live/motion';
import { board } from '../timetable/board';
import { formatClock, localNow } from '../timetable/time';
import { load, loadUpdates } from './data';
import { stillToCome, type Expected } from './journeys';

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

/** how long after its timetabled time a bus may still be on the way */
const LATEST = 45 * 60;
const REFRESH_MS = 30_000;

type Entry = { time: number; tripId: string; routeId: string; headsign: string } & Expected;

/** The next buses at a stop, with live times where TransLink gives them. */
export function StopPanel({ stopId, name, routeId, numbers, served, timeZone }: Props) {
  const [times, setTimes] = useState<Entry[] | 'failed'>();
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    let timer: number | undefined;
    setTimes(undefined);

    async function refresh() {
      try {
        const { date, seconds } = localNow(timeZone);
        // far enough ahead to reach tomorrow's first bus when today's have finished
        const list = (await board(load, stopId, date, seconds - LATEST, 30 * 3600))
          .filter((d) => !routeId || d.routeId === routeId)
          .slice(0, 60);
        // without live times the timetable is still shown
        const live = await loadUpdates(list.slice(0, 40).map((d) => d.tripId)).then(
          (r) => r.trips,
          (error: unknown) => (console.warn(error), {}),
        );
        if (!current) return;
        const midnight = Math.floor(Date.now() / 1000) - seconds;
        setTimes(stillToCome(list, live, stopId, seconds, midnight).slice(0, routeId ? 8 : 20));
      } catch (error) {
        console.warn(error);
        if (current) setTimes('failed');
      }
      if (current) timer = window.setTimeout(refresh, REFRESH_MS);
    }

    void refresh();
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [stopId, routeId, timeZone]);

  return (
    <>
      <h2>{name}</h2>
      <p class="secondary">
        {tr("Tap a time to say you are on it. ")}
        {routeId
          ? tr("Route {0}", numbers.get(routeId) ?? '')
          : served?.length
            ? tr("Routes {0}", served.join(', '))
            : ''}
      </p>
      {times === undefined && <p class="secondary">{tr("Loading times…")}</p>}
      {times === 'failed' && <p class="note">{tr("Times could not be loaded. Check your connection.")}</p>}
      {Array.isArray(times) && !times.length && (
        <p class="secondary">{tr("Nothing in the timetable for the next day.")}</p>
      )}
      {Array.isArray(times) && (
        <ol class="stops">
          {times.map((d) => {
            const key = `${d.tripId}:${d.time}`;
            return (
              <li key={key} class="choosable">
                <button type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
                  <strong class="when">{numbers.get(d.routeId)}</strong>
                  <span>
                    <strong>{d.headsign}</strong>
                    <span class={d.delay !== null && d.delay >= 60 ? 'note' : 'secondary'}>
                      {d.expected >= 86400 ? tr("Tomorrow. ") : ''}
                      {d.delay === null ? tr("Timetable only") : delayText(d.delay)}
                    </span>
                  </span>
                  <strong class="when">{formatClock(d.expected)}</strong>
                </button>
                {open === key && d.expected < 86400 && <BoardButton tripId={d.tripId} routeId={d.routeId} />}
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
