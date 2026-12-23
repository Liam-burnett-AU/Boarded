/**
 * One file per day with every trip that runs, for planning journeys on the
 * phone. Stops are numbered so the files stay small.
 */
import type { RouteFile, Services } from './format.ts';
import { addDays, runsOn } from './time.ts';

/** how far into the next day each file reaches, for trips after midnight */
const NEXT_MORNING = 6 * 3600;
export const PLAN_DAYS = 8;

/** data/<region>/plan/stops.json: stop ID, name, lat, lon */
export type PlanStops = [string, string, number, number][];

export interface PlanDay {
  date: string;
  /** route ID, number, GTFS type */
  routes: [string, string, number][];
  /** seconds after a trip starts, one for each stop */
  profiles: number[][];
  patterns: {
    route: number;
    stops: number[];
    /** start time (seconds after midnight), profile, trip ID without the region */
    trips: [number, number, string][];
  }[];
}

export function planFiles(
  region: string,
  routes: RouteFile[],
  services: Services,
  stop: (rawId: string) => { name: string; lat: number; lon: number },
  from: string,
  write: (path: string, content: unknown) => void,
): void {
  const stops: PlanStops = [];
  const numbers = new Map<string, number>();
  const number = (id: string) => {
    let n = numbers.get(id);
    if (n === undefined) {
      const s = stop(id.slice(region.length + 1));
      numbers.set(id, (n = stops.push([id, s.name, s.lat, s.lon]) - 1));
    }
    return n;
  };

  for (let i = 0; i < PLAN_DAYS; i++) {
    const date = addDays(from, i);
    const day: PlanDay = { date, routes: [], profiles: [], patterns: [] };
    for (const route of routes) {
      const patterns = new Map<number, PlanDay['patterns'][number]>();
      const profiles = new Map<number, number>();
      let routeAt: number | undefined;
      for (const [tripId, service, profileAt, start] of route.trips) {
        const profile = route.profiles[profileAt]!;
        const end = start + profile.departures.at(-1)!;
        const runs = services[service]!;
        const times: number[] = [];
        if (runsOn(runs, addDays(date, -1)) && end >= 86400) times.push(start - 86400);
        if (runsOn(runs, date)) times.push(start);
        if (start < NEXT_MORNING && runsOn(runs, addDays(date, 1))) times.push(start + 86400);
        if (!times.length) continue;

        routeAt ??= day.routes.push([route.id, route.shortName, route.type]) - 1;
        let pattern = patterns.get(profile.pattern);
        if (!pattern) {
          pattern = { route: routeAt, stops: route.patterns[profile.pattern]!.stops.map(number), trips: [] };
          patterns.set(profile.pattern, pattern);
          day.patterns.push(pattern);
        }
        let at = profiles.get(profileAt);
        if (at === undefined) profiles.set(profileAt, (at = day.profiles.push(profile.departures) - 1));
        const raw = tripId.slice(region.length + 1);
        for (const time of times) pattern.trips.push([time, at, raw]);
      }
      for (const pattern of patterns.values()) pattern.trips.sort((a, b) => a[0] - b[0]);
    }
    write(`plan/${date}.json`, day);
  }
  // last, so it holds every stop any day uses
  write('plan/stops.json', stops);
}
