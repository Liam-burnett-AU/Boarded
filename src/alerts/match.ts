/** Which alerts concern which routes. No browser code here. */
import { lineName } from '../live/lines.ts';
import type { Alert } from '../live/types.ts';

/** The name people use for a route: "333", "F1", or "Cleveland" for a train line. */
export function routeLabels(routeId: string): string[] {
  const raw = routeId.slice(routeId.indexOf(':') + 1);
  if (/^[A-Z]{4}-/.test(raw)) {
    // a through train belongs to the line at each end
    const names = [lineName(raw, true), lineName(raw)].filter((n) => n !== 'Train');
    return [...new Set(names.map((n) => n.replace(/ line$/, '')))];
  }
  return [raw.split('-')[0]!];
}

export const labelsOf = (alert: Alert) => [...new Set(alert.routes.flatMap(routeLabels))];

/** TransLink's text often loses the break between paragraphs: "changes.On Monday". */
export const paragraphs = (text: string) => text.replace(/([a-z0-9)][.!?])(?=[A-Z])/g, '$1\n\n');

/** So "Cleveland line", "cleveland" and a typed "Route 333" all match. */
export const tidy = (name: string) =>
  name.trim().toLowerCase().replace(/^(route|bus|train|tram|ferry) /, '').replace(/ line$/, '');

export const concerns = (alert: Alert, mine: Set<string>) =>
  labelsOf(alert).some((label) => mine.has(tidy(label)));

export const isNow = (alert: Alert, now: number) =>
  !alert.periods.length || alert.periods.some(([start, end]) => start <= now && (!end || end > now));

/** When it next applies, in seconds; 0 when it applies now. */
export const startsAt = (alert: Alert, now: number) =>
  isNow(alert, now) ? 0 : Math.min(...alert.periods.filter(([s]) => s > now).map(([s]) => s));

/** Finished for good. A saved list of alerts can be a day or more old. */
export const isOver = (alert: Alert, now: number) =>
  !isNow(alert, now) && !alert.periods.some(([start]) => start > now);

/** My routes first, then what is happening now, then what is coming soonest. Finished ones are left out. */
export const sortAlerts = (alerts: Alert[], mine: Set<string>, now: number) =>
  alerts.filter((a) => !isOver(a, now)).sort(
    (a, b) =>
      Number(concerns(b, mine)) - Number(concerns(a, mine)) ||
      startsAt(a, now) - startsAt(b, now) ||
      a.title.localeCompare(b.title),
  );
