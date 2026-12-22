import type { LiveIndex, LiveStop, NextStop, Vehicle } from '../src/live/types.ts';
import { tripUpdates, vehiclePositions } from './gtfs-rt.ts';

const RAIL = 2;

/** Joins the two live feeds to the timetable. */
export function trains(index: LiveIndex, positions: Uint8Array, updates: Uint8Array | null): Vehicle[] {
  const rail = vehiclePositions(positions).filter(
    (v) => index.routes[v.routeId] === RAIL && Number.isFinite(v.lat) && Number.isFinite(v.lon),
  );
  const delays = updates
    ? tripUpdates(updates, new Set(rail.map((v) => v.tripId)))
    : new Map<string, never>();
  const id = (raw: string) => `${index.region}:${raw}`;

  return rail.map((v) => {
    const update = delays
      .get(v.tripId)
      ?.find((u) => (v.stopSequence ? u.sequence === v.stopSequence : u.stopId === v.stopId));
    // platforms can change, so the live stop wins over the one in the position
    const stop = index.railStops[update?.stopId || v.stopId] ?? index.railStops[v.stopId];
    const next: NextStop | null = stop
      ? { name: stop[0], platform: stop[1], time: update?.time ?? null, delay: update?.delay ?? null }
      : null;
    return {
      id: id(v.id || v.tripId),
      label: v.label || v.id,
      routeId: id(v.routeId),
      tripId: id(v.tripId),
      lat: Math.round(v.lat * 1e5) / 1e5,
      lon: Math.round(v.lon * 1e5) / 1e5,
      time: v.time,
      next,
    };
  });
}

/** Live times for every stop one trip still reports. */
export function tripStops(index: LiveIndex, tripId: string, updates: Uint8Array): LiveStop[] {
  const raw = tripId.slice(tripId.indexOf(':') + 1);
  return (tripUpdates(updates, new Set([raw])).get(raw) ?? []).flatMap((u) => {
    const stop = index.railStops[u.stopId];
    return stop ? [{ name: stop[0], platform: stop[1], time: u.time, delay: u.delay }] : [];
  });
}
