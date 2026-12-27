/**
 * Works out what is shut right now from TransLink's alert wording. No browser
 * code here. An alert that has ended is ignored, so colours go back on their own.
 */
import { isNow } from '../alerts/match.ts';
import type { Alert, RailMap } from '../live/types.ts';

export interface Closures {
  /** stations and stops that are shut, by ID */
  places: Set<string>;
  /** train lines with track closed, such as "Cleveland" */
  lines: Set<string>;
  /** routes not running at all, by ID */
  routes: Set<string>;
}

/** what alerts call each line, and the names the app uses */
const LINE_WORDS: [RegExp, string[]][] = [
  [/cleveland/i, ['Cleveland']],
  [/shorncliffe/i, ['Shorncliffe']],
  [/beenleigh/i, ['Beenleigh']],
  [/gold coast|varsity lakes/i, ['Gold Coast']],
  [/airport/i, ['Airport']],
  [/caboolture/i, ['Caboolture']],
  [/gympie|sunshine coast/i, ['Gympie North', 'Sunshine Coast']],
  [/kippa|redcliffe/i, ['Redcliffe Peninsula']],
  [/ferny grove/i, ['Ferny Grove']],
  [/doomben/i, ['Doomben']],
  [/ipswich/i, ['Ipswich']],
  [/rosewood/i, ['Rosewood']],
  [/springfield/i, ['Springfield']],
];

/** The lines a track closure names, from its "Affected lines" or else its title. */
export function closedLines(alert: Alert): string[] {
  if (!/track closure|buses replace trains|no trains/i.test(`${alert.title} ${alert.text}`)) return [];
  const listed = /affected lines:?\s*(.*?)(?=next normal|dates|during|overview|these closures|$)/is.exec(alert.text)?.[1];
  // "All lines" closures are of some stations only, so nothing is painted for them
  if (listed && /all lines/i.test(listed)) return [];
  const from = listed ?? alert.title;
  return LINE_WORDS.flatMap(([words, names]) => (words.test(from) ? names : []));
}

const PLACE_CLOSED = /(stop|station|terminal|wharf|pontoon)\b.{0,40}\b(clos)|clos.{0,30}\b(stop|station|terminal|wharf)\b/i;

export function closures(alerts: Alert[], now: number, stationNames: Map<string, string>): Closures {
  const found: Closures = { places: new Set(), lines: new Set(), routes: new Set() };
  for (const alert of alerts) {
    if (!isNow(alert, now)) continue;
    for (const line of closedLines(alert)) found.lines.add(line);
    // effect 1 means no service at all
    if (alert.effect === 1) for (const route of alert.routes) found.routes.add(route);
    if (!PLACE_CLOSED.test(alert.title)) continue;
    const named = alert.stops.filter((id) => {
      const name = stationNames.get(id);
      return name && alert.title.toLowerCase().includes(name.toLowerCase());
    });
    // a station alert lists the stations around it too: only the named one is shut
    const stations = alert.stops.filter((id) => stationNames.has(id));
    const shut = named.length ? named : stations.length > 1 ? [] : alert.stops;
    for (const id of shut) found.places.add(id);
  }
  return found;
}

/**
 * The track and stations to paint on the train map. Alerts name whole lines, so
 * where the timetable still has trains on part of one, only the rest is painted.
 */
export function closedRail(rail: RailMap, shut: Closures, date: string) {
  const all = (lines: string[]) => lines.length > 0 && lines.every((line) => shut.lines.has(line));
  const running = rail.days?.[date];

  /** Of what is on a closed line, keeps what has no train; all of it if every part does. */
  function without<T>(items: T[], linesOf: (item: T) => string[], hasTrain: (i: number) => boolean): Set<number> {
    const chosen = new Set<number>();
    for (const line of shut.lines) {
      const mine = items.flatMap((item, i) => (all(linesOf(item)) && linesOf(item).includes(line) ? [i] : []));
      const empty = mine.filter((i) => !hasTrain(i));
      // nothing empty means the timetable has not caught up: trust the alert
      for (const i of empty.length ? empty : mine) chosen.add(i);
    }
    return chosen;
  }

  const tracks = without(rail.hops, (h) => h[0], (i) => running?.hops[i] === '1');
  const stations = without(rail.stations, (s) => rail.served[s[4]] ?? [], (i) => running?.stations[i] === '1');
  return {
    // shared track stays its own colour while any line on it still runs
    tracks: rail.hops.filter((_, i) => tracks.has(i)).map(([, path]) => path),
    stations: rail.stations.filter((s, i) => shut.places.has(s[4]) || stations.has(i)),
  };
}
