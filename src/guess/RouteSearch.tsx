/** Find the service yourself by its number or line, and say you are on it. */
import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { lineName } from '../live/lines';
import type { RouteList, Vehicle, VehiclesResponse } from '../live/types';
import { runningTrips } from '../map/estimate';
import { load, loadRoute } from '../map/data';
import type { Services } from '../timetable/format';
import { formatClock, localNow } from '../timetable/time';
import { BoardButton } from '../trips/BoardButton';

const ZONE = 'Australia/Brisbane';

interface Choice {
  tripId: string;
  routeId: string;
  title: string;
  detail: string;
  vehicle: Vehicle | undefined;
}

async function fleet(mode: string): Promise<Vehicle[]> {
  try {
    const response = await fetch(`./api/seq/vehicles?mode=${mode}`);
    return response.ok ? ((await response.json()) as VehiclesResponse).vehicles : [];
  } catch {
    return [];
  }
}

/** Services on the road matching the text: buses and ferries from the timetable, trains from the live feed. */
async function search(text: string): Promise<Choice[]> {
  const wanted = text.trim().toLowerCase();
  const trains = (await fleet('train'))
    .filter((v) => v.label.toLowerCase() === wanted || lineName(v.routeId).toLowerCase().startsWith(wanted))
    .map((v): Choice => ({
      tripId: v.tripId,
      routeId: v.routeId,
      title: tr("Train {0}", v.label),
      detail: `${lineName(v.routeId)}${v.next ? `, next ${v.next.name}` : ''}`,
      vehicle: v,
    }));

  const routes = (await load<RouteList>('routelist.json'))
    .filter((r) => r[1].toLowerCase() === wanted || (wanted.length >= 2 && r[1].toLowerCase().startsWith(wanted)))
    .slice(0, 12);
  if (!routes.length) return trains;
  const services = await load<Services>('services.json');
  const { date, seconds } = localNow(ZONE);
  const live = new Map((await Promise.all(['bus', 'ferry', 'tram'].map(fleet))).flat().map((v) => [v.tripId, v]));
  const found = await Promise.all(
    routes.map(async ([routeId, number]) => {
      const file = await loadRoute(routeId);
      // include ones running late, or about to leave
      return runningTrips(file, services, date, seconds - 900, 2700).map((t): Choice => ({
        tripId: t.tripId,
        routeId,
        title: `${number} towards ${t.headsign}`,
        detail: `${live.has(t.tripId) ? tr("On the map now") : tr("Timetable only")}, ${t.start > seconds ? 'leaves' : 'left'} ${formatClock(t.start)}`,
        vehicle: live.get(t.tripId),
      }));
    }),
  );
  return [...found.flat().sort((a, b) => Number(Boolean(b.vehicle)) - Number(Boolean(a.vehicle))), ...trains].slice(0, 30);
}

export function RouteSearch() {
  const [text, setText] = useState('');
  const [choices, setChoices] = useState<Choice[] | 'searching' | 'failed'>();
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    setOpen(null);
    if (text.trim().length < 2) return setChoices(undefined);
    let current = true;
    setChoices('searching');
    const wait = window.setTimeout(() => {
      search(text).then(
        (list) => current && setChoices(list),
        () => current && setChoices('failed'),
      );
    }, 400);
    return () => {
      current = false;
      window.clearTimeout(wait);
    };
  }, [text]);

  return (
    <section class="panel picker">
      <label>
        {tr("Know it? Search a route number, train number or line")}
        <input type="search" autocomplete="off" value={text} onInput={(e) => setText(e.currentTarget.value)} />
      </label>
      {choices === 'searching' && <p class="secondary">{tr("Searching…")}</p>}
      {choices === 'failed' && <p class="note">{tr("Could not search. Check your connection.")}</p>}
      {Array.isArray(choices) && !choices.length && <p class="secondary">{tr("Nothing by that name is running now.")}</p>}
      {Array.isArray(choices) && (
        <ul class="board">
          {choices.map((c) => (
            <li key={c.tripId}>
              <button type="button" aria-expanded={open === c.tripId} onClick={() => setOpen(open === c.tripId ? null : c.tripId)}>
                <span class="where">
                  <strong>{c.title}</strong>
                  <span class="secondary">{c.detail}</span>
                </span>
              </button>
              {open === c.tripId && <BoardButton tripId={c.tripId} routeId={c.routeId} vehicle={c.vehicle} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
