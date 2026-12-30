/** Where a finished trip went, as a line to draw. No browser code here. */
import type { Reach, RouteList, RouteMapFile } from '../live/types.ts';
import { fileName } from '../timetable/format.ts';
import type { PlanStops } from '../timetable/planfile.ts';
import type { End, Trip, TripMode } from './model.ts';

export type Point = [lon: number, lat: number];
type Load = <T>(path: string) => Promise<T>;

const metres = (a: Point, b: Point) =>
  Math.hypot((a[0] - b[0]) * 111_000 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 111_000);

/** The shortest way over the track between two stations. */
export function trainPath(hops: Reach['hops'], from: string, to: string): Point[] | null {
  const next = new Map<string, { to: string; path: Point[]; length: number }[]>();
  for (const [key, path] of Object.entries(hops)) {
    const [a, b] = key.split('>') as [string, string];
    const length = path.slice(1).reduce((sum, p, i) => sum + metres(path[i]!, p), 0);
    for (const [x, y, way] of [[a, b, path], [b, a, [...path].reverse()]] as const) {
      let list = next.get(x);
      if (!list) next.set(x, (list = []));
      list.push({ to: y, path: way, length });
    }
  }
  const best = new Map([[from, { far: 0, path: [] as Point[] }]]);
  const open = new Set([from]);
  while (open.size) {
    const here = [...open].reduce((a, b) => (best.get(a)!.far <= best.get(b)!.far ? a : b));
    if (here === to) return best.get(to)!.path;
    open.delete(here);
    for (const step of next.get(here) ?? []) {
      const far = best.get(here)!.far + step.length;
      if (far < (best.get(step.to)?.far ?? Infinity)) {
        best.set(step.to, { far, path: [...best.get(here)!.path, ...step.path] });
        open.add(step.to);
      }
    }
  }
  return null;
}

/** The part of a route from one place to another, going the route's way. */
export function slicePath(path: Point[], from: Point, to: Point): Point[] | null {
  const nearest = (spot: Point, after: number) => {
    let at = -1;
    let far = 400;
    for (let i = after; i < path.length; i++) {
      const d = metres(path[i]!, spot);
      if (d < far) [at, far] = [i, d];
    }
    return at;
  };
  const start = nearest(from, 0);
  const end = start < 0 ? -1 : nearest(to, start + 1);
  return end < 0 ? null : path.slice(start, end + 1);
}

const TYPES: Partial<Record<TripMode, number>> = { bus: 3, ferry: 4, tram: 0 };
const plain = (name: string) => name.replace(/,? (platform|stop) \w+$/i, '').replace(/ station$/i, '').trim().toLowerCase();

export interface Drawn {
  trip: Trip;
  line: Point[];
}

/** Trips written in by hand have only names, so their places are looked up. */
export function placer(load: Load) {
  let stops: Promise<PlanStops> | undefined;
  return async (end: End): Promise<Point | null> => {
    if (end.lat) return [end.lon, end.lat];
    const all = await (stops ??= load<PlanStops>('plan/stops.json'));
    const name = plain(end.stopName);
    const found =
      all.find(([, n]) => plain(n) === name) ?? (name.length > 3 ? all.find(([, n]) => plain(n).startsWith(name)) : undefined);
    return found ? [found[3], found[2]] : null;
  };
}

/** Along the track or road when it can be worked out, or else from stop to stop. */
export async function tripLine(trip: Trip, load: Load, place = placer(load)): Promise<Point[] | null> {
  if (!trip.alight) return null;
  const [from, to] = [await place(trip.board), await place(trip.alight)];
  if (!from || !to) return null;
  const through = trip.path?.length ? trip.path : [from, to];
  try {
    if (trip.mode === 'train') {
      const reach = await load<Reach>('reach.json');
      const station = (end: End) =>
        reach.stops[end.stopId]?.[0] ??
        Object.values(reach.stops).find(([, name]) => plain(name) === plain(end.stopName))?.[0];
      const [a, b] = [station(trip.board), station(trip.alight)];
      return (a && b && trainPath(reach.hops, a, b)) || through;
    }
    const type = TYPES[trip.mode];
    if (type === undefined) return through;
    const routes = trip.routeId
      ? [trip.routeId]
      : (await load<RouteList>('routelist.json'))
          .filter((r) => r[3] === type && r[1].toLowerCase() === trip.routeName.toLowerCase())
          .map((r) => r[0]);
    for (const id of routes) {
      const map = await load<RouteMapFile>(`routemap/${fileName(id)}.json`);
      for (const direction of map.directions) {
        const part = slicePath(direction.path, from, to);
        if (part) return part;
      }
    }
  } catch (error) {
    // a route since changed or removed still has its stops
    console.warn(error);
  }
  return through;
}
