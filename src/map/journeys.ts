/** Works out what to show for a trip or a station, from the small timetable files. */
import type { LiveStop, Reach } from '../live/types.ts';
import type { RouteFile } from '../timetable/format.ts';

export interface TripStop {
  id: string;
  stationId: string;
  name: string;
  platform: string;
  /** seconds from the start of the service day */
  time: number;
}

/** Stop ID to station ID, name and platform. */
export type StopNames = Reach['stops'];

/** Every stop of one trip with its scheduled time, or null if the timetable lacks it. */
export function scheduledStops(route: RouteFile, tripId: string, names: StopNames): TripStop[] | null {
  const trip = route.trips.find((t) => t[0] === tripId);
  if (!trip) return null;
  const [, , profileAt, start] = trip;
  const profile = route.profiles[profileAt]!;
  return route.patterns[profile.pattern]!.stops.map((stopId, i) => {
    const [stationId, name, platform] = names[stopId] ?? [stopId, stopId, ''];
    const offset = i === 0 ? profile.departures[i]! : (profile.arrivals ?? profile.departures)[i]!;
    return { id: stopId, stationId, name, platform, time: start + offset };
  });
}

export interface ShownStop extends TripStop {
  live: LiveStop | undefined;
  passed: boolean;
  /** like time, but allowing for the delay */
  expected: number;
}

/** Adds live times, and marks the stops before the one the train is heading to. */
export function withLive(stops: TripStop[], live: LiveStop[], next: number): ShownStop[] {
  let late: number | null = null;
  return stops.map((stop, i) => {
    // the same stop, or for trains a different platform of the same station
    const found = live.find((l) => l.id === stop.id) ?? live.find((l) => l.name && l.name === stop.name);
    if (found && found.delay !== null) late = found.delay;
    const passed = i < next;
    // a delay holds for the later stops until TransLink reports a different one
    const expected = passed ? stop.time : stop.time + (found?.delay ?? late ?? 0);
    return { ...stop, live: found, passed, expected };
  });
}

/** Stations and track reachable without changing trains, from the trips that leave here. */
export function reachable(
  stationId: string,
  departures: { routeId: string; tripId: string }[],
  routes: Map<string, RouteFile>,
  reach: Reach,
): { stations: Set<string>; lines: [number, number][][]; trips: Set<string> } {
  const stations = new Set<string>();
  const hops = new Set<string>();
  const trips = new Map(
    [...routes].map(([id, route]) => [id, new Map(route.trips.map((t) => [t[0], t[2]]))]),
  );
  for (const { routeId, tripId } of departures) {
    const route = routes.get(routeId);
    const profile = trips.get(routeId)?.get(tripId);
    if (!route || profile === undefined) continue;
    const calls = route.patterns[route.profiles[profile]!.pattern]!.stops.map(
      (s) => reach.stops[s]?.[0] ?? s,
    );
    const here = calls.indexOf(stationId);
    if (here < 0) continue;
    for (let i = here + 1; i < calls.length; i++) {
      stations.add(calls[i]!);
      hops.add(`${calls[i - 1]}>${calls[i]}`);
    }
  }
  return {
    stations,
    lines: [...hops].flatMap((h) => (reach.hops[h] ? [reach.hops[h]] : [])),
    trips: new Set(departures.map((d) => d.tripId)),
  };
}

export interface Expected {
  /** seconds after midnight today, allowing for any delay */
  expected: number;
  /** seconds late, or null when only the timetable is known */
  delay: number | null;
}

/**
 * Keeps the departures that have not left yet, so a late bus stays listed after
 * its timetabled time. epochMidnight turns live times into seconds today.
 */
export function stillToCome<T extends { time: number; tripId: string }>(
  departures: T[],
  live: Record<string, LiveStop[]>,
  stopId: string,
  now: number,
  epochMidnight: number,
): (T & Expected)[] {
  return departures
    .map((d) => {
      // tomorrow's run of a trip must not pick up today's live times
      const update = d.time - now < 12 * 3600 ? live[d.tripId]?.find((u) => u.id === stopId) : undefined;
      const delay = update?.delay ?? null;
      const expected = update?.time ? update.time - epochMidnight : d.time + (delay ?? 0);
      return { ...d, expected, delay };
    })
    .filter((d) => d.expected >= now - 60)
    .sort((a, b) => a.expected - b.expected);
}
