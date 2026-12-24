/** Where the vehicle for each leg is now, and how late it runs. */
import { useEffect, useState } from 'preact/hooks';
import type { Vehicle, VehiclesResponse } from '../live/types';
import { loadUpdates } from '../map/data';
import { baseName, LONG_DISTANCE } from './data';
import type { Option } from './options';
import type { Journey, Leg, Stop } from './raptor';
import { MODE_OF } from './words';

type Ride = Extract<Leg, { kind: 'ride' }>;

export interface Running {
  vehicle: Vehicle;
  number: string;
  /** already gone from your stop */
  passed: boolean;
  /** the one to catch */
  next: boolean;
}

export interface LegLive {
  /** every vehicle on the map that goes your way */
  running: Running[];
  vehicle: Vehicle | undefined;
  /** seconds late at your stop and where you get off; null when not known */
  late: number | null;
  lateOff: number | null;
  /** stops between the vehicle and yours; negative once it has passed */
  away: number | null;
}

const HIDDEN_AFTER = 600;
const SHOWN_COMING = 5;
const SHOWN_GONE = 2;

export function stopsAway(
  ride: { calls: string[]; boardAt: number },
  vehicle: Vehicle,
  stops: Map<string, Stop>,
): number | null {
  let at = ride.calls.indexOf(vehicle.stopId);
  // a train can be moved to another platform of the same station
  if (at < 0 && vehicle.next) {
    const name = vehicle.next.name;
    at = ride.calls.findIndex((id) => baseName(stops.get(id)?.name ?? '').startsWith(name));
  }
  return at < 0 ? null : ride.boardAt - at;
}

/** The planned service if it can still be caught, otherwise the soonest other one. */
export function pickRunning(
  vehicles: Vehicle[],
  options: Map<string, Option>,
  planned: string,
  stops: Map<string, Stop>,
  now: number,
): Running[] {
  const list = vehicles.flatMap((vehicle) => {
    const option = options.get(vehicle.tripId);
    if (!option) return [];
    const away = stopsAway(option, vehicle, stops);
    const passed = away === null ? option.time < now : away < 0;
    return [{ vehicle, number: option.number, passed, next: false, time: option.time }];
  });
  const open = list.filter((r) => !r.passed).sort((a, b) => a.time - b.time);
  const next = open.find((r) => r.vehicle.tripId === planned) ?? open[0];
  // a busy line has dozens: keep the next few to come and the last couple gone
  const coming = open.slice(0, SHOWN_COMING);
  if (next && !coming.includes(next)) coming[coming.length - 1] = next;
  const gone = list.filter((r) => r.passed).sort((a, b) => b.time - a.time).slice(0, SHOWN_GONE);
  return [...gone, ...coming].map(({ time: _time, ...r }) => ({ ...r, next: r.vehicle === next?.vehicle }));
}

/** Refreshes while the journey is on screen; today's journeys only. */
export function useLegs(
  journey: Journey,
  stops: Map<string, Stop>,
  options: Map<string, Option>[],
  now: () => number,
  today: boolean,
): (LegLive | null)[] {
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
        // one request for each kind of transport in the journey
        const modes = [...new Set(rides.flatMap((r) => MODE_OF[r.type] ?? []))];
        const fetched = new Map(
          await Promise.all(
            modes.map(async (mode) => {
              try {
                const response = await fetch(`./api/seq/vehicles?mode=${mode}`);
                if (!response.ok) return [mode, [] as Vehicle[]] as const;
                const data: VehiclesResponse = await response.json();
                const fresh = data.vehicles.filter((v) => data.generatedAt - v.time <= HIDDEN_AFTER);
                return [mode, fresh] as const;
              } catch {
                return [mode, [] as Vehicle[]] as const; // the timetable still stands without live positions
              }
            }),
          ),
        );
        if (!current) return;
        setLive(
          rides.map((r, i) => {
            if (r.type === LONG_DISTANCE) return null;
            const delayAt = (id: string) => updates[r.tripId]?.find((u) => u.id === id)?.delay ?? null;
            const vehicles = fetched.get(MODE_OF[r.type]!) ?? [];
            const vehicle = vehicles.find((v) => v.tripId === r.tripId);
            return {
              running: pickRunning(vehicles, options[i]!, r.tripId, stops, now()),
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
