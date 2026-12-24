/** One small file per route with everything needed to draw it. */
import type { RouteMapFile } from '../live/types.ts';
import type { RouteFile } from './format.ts';
import { cutHops } from './rail.ts';
import { simplify } from './simplify.ts';
import type { Row } from './split.ts';

const round = (n: number) => Math.round(n * 1e5) / 1e5;

const mostCommon = <T>(values: T[]): T => {
  const seen = new Map<T, number>();
  for (const v of values) seen.set(v, (seen.get(v) ?? 0) + 1);
  return [...seen].sort((a, b) => b[1] - a[1])[0]![0];
};

export function routeMap(
  region: string,
  file: RouteFile,
  trip: (rawId: string) => Row,
  stops: Map<string, Row>,
  shapes: Map<string, [number, number, number][]>,
): RouteMapFile {
  const raw = (id: string) => id.slice(region.length + 1);
  // one entry per trip: its pattern, direction and headsign
  const runs = file.trips.map(([tripId, , profile, , headsign]) => ({
    pattern: file.profiles[profile]!.pattern,
    direction: Number(trip(raw(tripId)).direction_id || 0),
    headsign,
  }));

  const map: RouteMapFile = { stops: {}, patternDirection: [], directions: [], hops: {} };
  for (const run of runs) map.patternDirection[run.pattern] = run.direction;
  for (const pattern of file.patterns) {
    for (const id of pattern.stops) {
      const s = stops.get(raw(id))!;
      map.stops[id] = [s.stop_name!, round(Number(s.stop_lon)), round(Number(s.stop_lat)), s.platform_code ?? ''];
    }
  }

  const along = (shape: string) =>
    (shapes.get(raw(shape)) ?? [])
      .sort((a, b) => a[0] - b[0])
      .map(([, lat, lon]): [number, number] => [lon, lat]);
  for (const pattern of file.patterns) {
    const keys = pattern.stops.slice(1).map((s, i) => `${pattern.stops[i]}>${s}`);
    if (keys.every((key) => key in map.hops)) continue;
    const positions = pattern.stops.map((s): [number, number] => [map.stops[s]![1], map.stops[s]![2]]);
    cutHops(along(pattern.shape), positions).forEach((path, i) => (map.hops[keys[i]!] ??= path));
  }

  for (const [id, list] of [...Map.groupBy(runs, (r) => r.direction)].sort((a, b) => a[0] - b[0])) {
    const pattern = file.patterns[mostCommon(list.map((r) => r.pattern))]!;
    const shape = along(pattern.shape);
    const path = shape.length > 1 ? shape : pattern.stops.map((s): [number, number] => [map.stops[s]![1], map.stops[s]![2]]);
    map.directions.push({
      id,
      headsign: mostCommon(list.map((r) => r.headsign)),
      stops: pattern.stops,
      path: simplify(path, 0.00008).map(([x, y]) => [round(x), round(y)]),
    });
  }
  return map;
}
