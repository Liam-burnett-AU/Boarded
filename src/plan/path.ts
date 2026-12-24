/** The track, road or water a ride follows, pieced together stop by stop. */
import type { Reach, RouteMapFile } from '../live/types';
import { LONG_DISTANCE } from './data';
import type { Leg } from './raptor';

type Ride = Extract<Leg, { kind: 'ride' }>;
type Point = [number, number];

export function joinHops(
  stops: { id: string; lat: number; lon: number }[],
  hop: (from: string, to: string) => Point[] | undefined,
): Point[] {
  return stops.flatMap((stop, i): Point[] => {
    const next = stops[i + 1];
    if (!next) return i ? [] : [[stop.lon, stop.lat]];
    // no path known: a straight line still shows the way
    return hop(stop.id, next.id) ?? [[stop.lon, stop.lat], [next.lon, next.lat]];
  });
}

export async function ridePath(ride: Ride, load: <T>(path: string) => Promise<T>, fileName: (id: string) => string): Promise<Point[]> {
  // there is no track data for long distance trains
  if (ride.type === LONG_DISTANCE) return joinHops(ride.stops, () => undefined);
  if (ride.type === 2) {
    const reach = await load<Reach>('reach.json');
    const station = (id: string) => reach.stops[id]?.[0] ?? id;
    return joinHops(ride.stops, (a, b) => reach.hops[`${station(a)}>${station(b)}`]);
  }
  const map = await load<RouteMapFile>(`routemap/${fileName(ride.routeId)}.json`);
  return joinHops(ride.stops, (a, b) => map.hops[`${a}>${b}`]);
}
