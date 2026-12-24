/** Departures for one place, kept up to date. */
import { useEffect, useState } from 'preact/hooks';
import { lineName } from '../live/lines';
import type { RouteList, Vehicle, VehiclesResponse } from '../live/types';
import { load, loadRoute } from '../map/data';
import { board, type BoardEntry } from '../timetable/board';
import type { RouteFile } from '../timetable/format';
import { localNow } from '../timetable/time';
import { arrivals, type Arrival } from './arrivals';

export const ZONE = 'Australia/Brisbane';
/** how long after its timetabled time a service may still be on the way */
const LATEST = 20 * 60;
const HIDDEN_AFTER = 600;
const MODE: Record<number, string> = { 0: 'tram', 3: 'bus', 4: 'ferry' };

export interface Departure extends Arrival {
  /** "333", "F1", or "Train" */
  badge: string;
  /** the route's full name for filtering: "333" or "Cleveland line" */
  route: string;
  /** undefined for trains */
  mode: 'bus' | 'tram' | 'ferry' | undefined;
}

/**
 * Only whole fleets are asked for, never particular trips, so the server cannot
 * tell which stops are near you.
 */
async function fleet(modes: string[]): Promise<Map<string, Vehicle>> {
  const lists = await Promise.all(
    modes.map(async (mode) => {
      try {
        const response = await fetch(`./api/seq/vehicles?mode=${mode}`);
        if (!response.ok) return [];
        const data: VehiclesResponse = await response.json();
        return data.vehicles.filter((v) => data.generatedAt - v.time <= HIDDEN_AFTER);
      } catch {
        return []; // the timetable still stands
      }
    }),
  );
  return new Map(lists.flat().map((v) => [v.tripId, v]));
}

export function useDepartures(ids: string[], seconds: number, limit: number): Departure[] | 'failed' | undefined {
  const [list, setList] = useState<Departure[] | 'failed'>();
  const key = ids.join();

  useEffect(() => {
    let current = true;
    let timer: number | undefined;
    setList(undefined);

    async function refresh() {
      try {
        const now = localNow(ZONE);
        const entries: BoardEntry[] = (
          await Promise.all(ids.map((id) => board(load, id, now.date, now.seconds - LATEST, seconds + LATEST)))
        )
          .flat()
          .sort((a, b) => a.time - b.time)
          .slice(0, limit + 40);
        const routes = await load<RouteList>('routelist.json');
        const known = new Map(routes.map((r) => [r[0], r]));
        const files = new Map(
          await Promise.all(
            [...new Set(entries.map((e) => e.routeId))].map(
              async (id) => [id, await loadRoute(id).catch(() => undefined)] as const,
            ),
          ),
        );
        const calls = (e: BoardEntry) => {
          const file: RouteFile | undefined = files.get(e.routeId);
          const trip = file?.trips.find((t) => t[0] === e.tripId);
          return trip && file!.patterns[file!.profiles[trip[2]]!.pattern]!.stops;
        };
        const modes = [...new Set(entries.map((e) => MODE[known.get(e.routeId)?.[3] ?? -1] ?? 'train'))];
        const vehicles = await fleet(modes);
        if (!current) return;
        setList(
          arrivals(entries, vehicles, calls, now.seconds)
            .slice(0, limit)
            .map((a): Departure => {
              const info = known.get(a.routeId);
              return info
                ? { ...a, badge: info[1], route: info[1], mode: MODE[info[3]] as Departure['mode'] }
                : { ...a, badge: 'Train', route: lineName(a.routeId), mode: undefined };
            }),
        );
      } catch (error) {
        console.warn(error);
        if (current) setList('failed');
      }
      if (current) timer = window.setTimeout(refresh, 30_000);
    }

    void refresh();
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [key, seconds, limit]);

  return list;
}
