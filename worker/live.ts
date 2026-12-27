import type { Alert, Counts, LiveIndex, LiveStop, NextStop, Vehicle } from '../src/live/types.ts';
import { alerts, tripUpdates, vehiclePositions, type Position } from './gtfs-rt.ts';

const RAIL = 2;
const BUS = 3;
const FERRY = 4;
const TRAM = 0;
const ROUTE_MODES = { bus: BUS, ferry: FERRY, tram: TRAM };
export type RouteMode = keyof typeof ROUTE_MODES;
const MODES: Record<number, keyof Counts> = { 0: 'tram', 2: 'train', 3: 'bus', 4: 'ferry' };

const located = (v: Position) => Number.isFinite(v.lat) && Number.isFinite(v.lon);

function vehicle(region: string, v: Position, next: NextStop | null): Vehicle {
  const id = (raw: string) => `${region}:${raw}`;
  return {
    id: id(v.id || v.tripId),
    label: v.label || v.id,
    routeId: id(v.routeId),
    tripId: id(v.tripId),
    lat: Math.round(v.lat * 1e5) / 1e5,
    lon: Math.round(v.lon * 1e5) / 1e5,
    time: v.time,
    stopId: v.stopId ? id(v.stopId) : '',
    next,
  };
}

/**
 * Buses, ferries or trams, optionally on one route. No delays: reading them for a
 * thousand trips costs too much, so the phone asks for one trip when wanted.
 */
export function vehiclesOf(
  index: LiveIndex,
  mode: RouteMode,
  positions: Uint8Array,
  routeId?: string,
): Vehicle[] {
  const type = ROUTE_MODES[mode];
  return vehiclePositions(positions)
    .filter((v) => index.routes[v.routeId] === type && located(v))
    .filter((v) => !routeId || `${index.region}:${v.routeId}` === routeId)
    .map((v) => vehicle(index.region, v, null));
}

export function counts(index: LiveIndex, positions: Uint8Array): Counts {
  const total: Counts = {};
  for (const v of vehiclePositions(positions)) {
    const mode = MODES[index.routes[v.routeId] ?? -1];
    if (mode && located(v)) total[mode] = (total[mode] ?? 0) + 1;
  }
  return total;
}

/** Joins the two live feeds to the timetable. */
export function trains(index: LiveIndex, positions: Uint8Array, updates: Uint8Array | null): Vehicle[] {
  const rail = vehiclePositions(positions).filter(
    (v) => index.routes[v.routeId] === RAIL && located(v),
  );
  const delays = updates
    ? tripUpdates(updates, new Set(rail.map((v) => v.tripId)))
    : new Map<string, never>();

  return rail.map((v) => {
    const stopsAhead = delays.get(v.tripId);
    const update = stopsAhead?.find((u) =>
      v.stopSequence ? u.sequence === v.stopSequence : u.stopId === v.stopId,
    );
    // still to reach Central, going by the stop numbers in the trip
    const beforeCity = Boolean(
      v.stopSequence &&
        stopsAhead?.some((u) => u.sequence >= v.stopSequence && index.railStops[u.stopId]?.[0] === 'Central'),
    );
    // platforms can change, so the live stop wins over the one in the position
    const stop = index.railStops[update?.stopId || v.stopId] ?? index.railStops[v.stopId];
    const next: NextStop | null = stop
      ? { name: stop[0], platform: stop[1], time: update?.time ?? null, delay: update?.delay ?? null }
      : null;
    return { ...vehicle(index.region, v, next), ...(beforeCity && { beforeCity }) };
  });
}

/** Live times for every stop each of these trips still reports. */
export function tripStops(index: LiveIndex, tripIds: string[], updates: Uint8Array): Record<string, LiveStop[]> {
  const raw = tripIds.map((id) => id.slice(id.indexOf(':') + 1));
  const found = tripUpdates(updates, new Set(raw));
  return Object.fromEntries(
    tripIds.map((tripId, i) => [
      tripId,
      (found.get(raw[i]!) ?? []).map((u) => {
        const [name = '', platform = ''] = index.railStops[u.stopId] ?? [];
        return { id: `${index.region}:${u.stopId}`, name, platform, time: u.time, delay: u.delay };
      }),
    ]),
  );
}

/** Alerts that are still to finish, with region prefixed IDs. */
export function currentAlerts(region: string, feed: Uint8Array, now: number): Alert[] {
  const id = (raw: string) => `${region}:${raw}`;
  const seen = new Set<string>();
  return alerts(feed)
    // regions number their own alerts, and can repeat a statewide one
    .filter((a) => !seen.has(`${a.id}|${a.title}`) && Boolean(seen.add(`${a.id}|${a.title}`)))
    .filter((a) => !a.periods.length || a.periods.some(([, end]) => !end || end > now))
    .map((a) => ({
      ...a,
      id: id(a.id),
      // only web links are passed on to be tapped
      url: /^https:\/\//.test(a.url) ? a.url : '',
      routes: [...new Set(a.routes)].map(id),
      stops: [...new Set(a.stops)].map(id),
    }));
}
