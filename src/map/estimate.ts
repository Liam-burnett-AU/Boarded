/** Where a service should be by the timetable, for those with no live position. No browser code here. */
import type { RouteFile, Services } from '../timetable/format.ts';
import { addDays, runsOn } from '../timetable/time.ts';

export interface Running {
  tripId: string;
  headsign: string;
  /** seconds after midnight today that it leaves and arrives */
  start: number;
  end: number;
  stops: string[];
  /** seconds after midnight today, one for each stop */
  times: number[];
}

/** Trips on the road now, or leaving within `soon` seconds. */
export function runningTrips(
  route: RouteFile,
  services: Services,
  date: string,
  now: number,
  soon = 0,
): Running[] {
  return route.trips.flatMap(([tripId, service, profileAt, start, headsign]) => {
    const profile = route.profiles[profileAt]!;
    const last = profile.departures[profile.departures.length - 1]!;
    // yesterday's late trips count too
    return [-1, 0].flatMap((day): Running[] => {
      const begins = start + day * 86_400;
      if (begins > now + soon || begins + last < now) return [];
      if (!runsOn(services[service]!, addDays(date, day))) return [];
      return [{
        tripId,
        headsign,
        start: begins,
        end: begins + last,
        stops: route.patterns[profile.pattern]!.stops,
        times: profile.departures.map((d) => begins + d),
      }];
    });
  });
}

/** Between the stops either side of the time, following the road where it is known. */
export function estimatePosition(
  trip: Running,
  now: number,
  at: (stopId: string) => [number, number] | undefined,
  hop: (from: string, to: string) => [number, number][] | undefined,
): [number, number] | null {
  const next = trip.times.findIndex((t) => t > now);
  if (next <= 0) return at(trip.stops[next === 0 ? 0 : trip.stops.length - 1]!) ?? null;
  const [a, b] = [trip.stops[next - 1]!, trip.stops[next]!];
  const share = (now - trip.times[next - 1]!) / (trip.times[next]! - trip.times[next - 1]! || 1);
  const ends = [at(a), at(b)];
  const path = hop(a, b) ?? (ends[0] && ends[1] ? [ends[0], ends[1]] : null);
  if (!path?.length) return null;
  const lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i]![0], p[1] - path[i]![1]));
  let along = share * lengths.reduce((x, y) => x + y, 0);
  for (const [i, length] of lengths.entries()) {
    if (along <= length) {
      const s = length ? along / length : 0;
      return [path[i]![0] + (path[i + 1]![0] - path[i]![0]) * s, path[i]![1] + (path[i + 1]![1] - path[i]![1]) * s];
    }
    along -= length;
  }
  return path[path.length - 1]!;
}

/** Buses standing in for trains, which TransLink gives no live position for. */
export const isReplacement = (longName: string) => /replacement|rail ?bus/i.test(longName);
