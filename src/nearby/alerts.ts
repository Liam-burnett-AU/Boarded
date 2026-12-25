/** Alerts worth putting on the home screen. No browser code here. */
import { concerns, sortAlerts, startsAt } from '../alerts/match.ts';
import type { Alert } from '../live/types.ts';
import { ONE_PLACE } from '../plan/important.ts';

/** how far ahead to warn, so weekend work shows up in time */
const AHEAD = 2 * 86_400;

export function homeAlerts(
  alerts: Alert[],
  routes: Set<string>,
  /** saved stop IDs, and the stations they belong to */
  stops: Set<string>,
  now: number,
): Alert[] {
  const atMyStop = (a: Alert) => a.stops.some((s) => stops.has(s));
  const wanted = alerts.filter((a) => {
    const start = startsAt(a, now);
    if (start > now + AHEAD) return false; // includes alerts that have finished
    if (atMyStop(a)) return true;
    // another stop closing on a route you use would only be noise here
    return concerns(a, routes) && !(a.stops.length && ONE_PLACE.test(a.title));
  });
  // your own stops come first
  return sortAlerts(wanted, routes, now).sort((a, b) => Number(atMyStop(b)) - Number(atMyStop(a)));
}
