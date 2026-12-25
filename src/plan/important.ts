/** The few alerts that could actually spoil a planned journey. No browser code here. */
import type { Alert } from '../live/types.ts';
import { LONG_DISTANCE } from './data.ts';
import type { Journey } from './raptor.ts';

/** GTFS effects that mean you may not get there as planned: none, reduced, detour. */
const SERIOUS_EFFECTS = new Set([1, 2, 4]);
const SERIOUS = /clos|cancel|replac|suspend|track ?work|no (train|bus|ferry|tram|service)|not (stopping|running)|detour|disrupt/i;
/** wording about one stop or station, which only matters if you use it */
export const ONE_PLACE = /(stop|station|terminal|wharf)\b.{0,40}\b(clos|mov|relocat)|temporary stop/i;
/** a single late running service: the live delay already shows that */
const LATE = /delayed (up to|by)|running late/i;

/** "seq:SHCL-5" and "seq:SHCL-6" are the same service after a timetable change. */
const code = (id: string) => id.slice(id.indexOf(':') + 1).split('-')[0]!;

/**
 * stationOf maps a train platform to its station, since closures name the station.
 * midnight is the start of the journey's day, in seconds since 1970.
 */
export function importantFor(
  alerts: Alert[],
  journey: Journey,
  midnight: number,
  stationOf: (stopId: string) => string | undefined,
): Alert[] {
  const rides = journey.legs.flatMap((l) => (l.kind === 'ride' && l.type !== LONG_DISTANCE ? [l] : []));
  const routes = new Set(rides.map((r) => code(r.routeId)));
  // only the stops where you get on or off
  const places = new Set(
    rides.flatMap((r) => [r.stops[0]!.id, r.stops.at(-1)!.id].flatMap((id) => [id, stationOf(id) ?? id])),
  );
  const [from, to] = [midnight + journey.start, midnight + journey.end];

  return alerts.filter((a) => {
    const during = !a.periods.length || a.periods.some(([start, end]) => start <= to && (!end || end > from));
    if (!during || LATE.test(a.title)) return false;
    const serious = SERIOUS_EFFECTS.has(a.effect) || SERIOUS.test(a.title);
    const myStop = a.stops.some((s) => places.has(s));
    if (myStop) return serious || ONE_PLACE.test(a.title);
    // a closure of some other stop on your route does not stop you
    if (a.stops.length && ONE_PLACE.test(a.title)) return false;
    return serious && a.routes.some((r) => routes.has(code(r)));
  });
}
