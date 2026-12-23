/** Where the vehicle for each leg is now, and how late it runs. */
import { useEffect, useState } from 'preact/hooks';
import type { Vehicle, VehiclesResponse } from '../live/types';
import { loadUpdates } from '../map/data';
import { baseName, LONG_DISTANCE } from './data';
import type { Journey, Leg, Stop } from './raptor';
import { MODE_OF } from './words';

type Ride = Extract<Leg, { kind: 'ride' }>;

export interface LegLive {
  vehicle: Vehicle | undefined;
  /** seconds late at your stop and where you get off; null when not known */
  late: number | null;
  lateOff: number | null;
  /** stops between the vehicle and yours; negative once it has passed */
  away: number | null;
}

const HIDDEN_AFTER = 600;

export function stopsAway(ride: Ride, vehicle: Vehicle, stops: Map<string, Stop>): number | null {
  let at = ride.calls.indexOf(vehicle.stopId);
  // a train can be moved to another platform of the same station
  if (at < 0 && vehicle.next) {
    const name = vehicle.next.name;
    at = ride.calls.findIndex((id) => baseName(stops.get(id)?.name ?? '').startsWith(name));
  }
  return at < 0 ? null : ride.boardAt - at;
}

/** Refreshes while the journey is on screen; today's journeys only. */
export function useLegs(journey: Journey, stops: Map<string, Stop>, today: boolean): (LegLive | null)[] {
  const [live, setLive] = useState<(LegLive | null)[]>([]);

  useEffect(() => {
    let current = true;
    let timer: number | undefined;
    const rides = journey.legs.filter((l): l is Ride => l.kind === 'ride');
    setLive([]);

    async function refresh() {
      const tripIds = rides.filter((r) => r.type !== LONG_DISTANCE).map((r) => r.tripId);
      if (!document.hidden && tripIds.length) {
        const updates = await loadUpdates(tripIds).then(
          (r) => r.trips,
          () => ({}) as Record<string, never>,
        );
        const vehicles = await Promise.all(
          rides.map(async (r) => {
            const mode = MODE_OF[r.type];
            if (!mode) return undefined;
            try {
              const response = await fetch(`./api/seq/vehicles?mode=${mode}&route=${encodeURIComponent(r.routeId)}`);
              if (!response.ok) return undefined;
              const data: VehiclesResponse = await response.json();
              return data.vehicles.find((v) => v.tripId === r.tripId && data.generatedAt - v.time <= HIDDEN_AFTER);
            } catch {
              return undefined; // the timetable still stands without live positions
            }
          }),
        );
        if (!current) return;
        setLive(
          rides.map((r, i) => {
            if (r.type === LONG_DISTANCE) return null;
            const delayAt = (id: string) => updates[r.tripId]?.find((u) => u.id === id)?.delay ?? null;
            const vehicle = vehicles[i];
            return {
              vehicle,
              late: delayAt(r.stops[0]!.id),
              lateOff: delayAt(r.stops.at(-1)!.id),
              away: vehicle ? stopsAway(r, vehicle, stops) : null,
            };
          }),
        );
      }
      if (current) timer = window.setTimeout(refresh, 15_000);
    }

    if (today) void refresh();
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [journey, today]);

  return live;
}
