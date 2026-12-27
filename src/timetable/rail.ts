/** Builds what the map draws under the trains: lines, stations and platforms. */
import type { RailMap } from '../live/types.ts';
import { simplify } from './simplify.ts';

type Point = [lon: number, lat: number];

export interface Platform {
  id: string;
  /** the station's raw stop ID */
  station: string;
  name: string;
  platform: string;
  at: Point;
}

// flat earth metres are plenty over the size of South East Queensland
const METRES_LAT = 111_000;
const METRES_LON = 98_500;
const metres = ([ax, ay]: Point, [bx, by]: Point) =>
  Math.hypot((ax - bx) * METRES_LON, (ay - by) * METRES_LAT);
const round = ([x, y]: Point): Point => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5];

/** Tracks closer together than this are drawn as one line. */
const SAME_TRACK = 60;
const STEP = 20;

function densify(shape: Point[]): Point[] {
  const dense = shape.slice(0, 1);
  for (let i = 1; i < shape.length; i++) {
    const [a, b] = [shape[i - 1]!, shape[i]!];
    const steps = Math.ceil(metres(a, b) / STEP);
    for (let s = 1; s <= steps; s++) {
      dense.push([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]);
    }
  }
  return dense;
}

/** Remembers points, to ask whether any lies close to another. */
function nearby() {
  const cells = new Map<string, Point[]>();
  const cell = ([x, y]: Point, dx = 0, dy = 0) =>
    `${Math.floor((x * METRES_LON) / SAME_TRACK) + dx},${Math.floor((y * METRES_LAT) / SAME_TRACK) + dy}`;
  return {
    add(p: Point) {
      const list = cells.get(cell(p));
      if (list) list.push(p);
      else cells.set(cell(p), [p]);
    },
    has(p: Point): boolean {
      for (const dx of [-1, 0, 1]) {
        for (const dy of [-1, 0, 1]) {
          if (cells.get(cell(p, dx, dy))?.some((q) => metres(p, q) <= SAME_TRACK)) return true;
        }
      }
      return false;
    },
  };
}

const length = (line: Point[]) => line.slice(1).reduce((sum, p, i) => sum + metres(line[i]!, p), 0);

/** A route's path, with the colour of each end. */
export interface RouteShape {
  path: Point[];
  from: string;
  to: string;
}

/**
 * One entry for every colour on every stretch of track. Shared track gets a
 * sideways slot for each colour, so they are drawn next to each other.
 */
export function colourLines(shapes: RouteShape[], city: Point | undefined): RailMap['lines'] {
  const pieces = new Map<string, Point[][]>();
  const add = (colour: string, path: Point[]) => {
    if (path.length < 2) return;
    const list = pieces.get(colour);
    if (list) list.push(path);
    else pieces.set(colour, [path]);
  };
  for (const { path, from, to } of shapes) {
    let split = -1;
    if (city && from !== to) {
      for (let i = 0; i < path.length; i++) {
        if (split < 0 || metres(path[i]!, city) < metres(path[split]!, city)) split = i;
      }
    }
    // only a path that really passes through the city changes colour there
    if (split < 0 || metres(path[split]!, city!) > 500) add(to, path);
    else {
      add(from, path.slice(0, split + 1));
      add(to, path.slice(split));
    }
  }

  const colours = [...pieces.keys()].sort();
  const grids = colours.map((colour) => {
    const grid = nearby();
    for (const path of pieces.get(colour)!) densify(path).forEach(grid.add);
    return grid;
  });

  const out: RailMap['lines'] = [];
  for (const line of mergeLines([...pieces.values()].flat())) {
    const dense = densify(line);
    // which colours run here, as a string of indexes such as "0,3"
    const here = dense.map((p) => colours.map((_, i) => i).filter((i) => grids[i]!.has(p)).join(','));
    const runs: { key: string; points: Point[] }[] = [];
    dense.forEach((p, i) => {
      const last = runs.at(-1);
      if (last && (here[i] === last.key || !here[i])) last.points.push(p);
      else runs.push({ key: here[i]!, points: last ? [last.points.at(-1)!, p] : [p] });
    });
    // a very short change is noise where tracks cross or converge
    const steady: typeof runs = [];
    for (const run of runs) {
      const last = steady.at(-1);
      if (last && (length(run.points) < 150 || last.key === run.key)) last.points.push(...run.points);
      else if (last && length(last.points) < 150) {
        last.key = run.key;
        last.points.push(...run.points);
      } else steady.push(run);
    }
    for (const { key, points } of steady) {
      if (!key || points.length < 2) continue;
      // the same direction everywhere, so each colour keeps its side
      const [a, b] = [points[0]!, points.at(-1)!];
      const backwards = b[1] - a[1] + (b[0] - a[0]) < 0;
      const path = simplify(backwards ? [...points].reverse() : points, 0.00006).map(round);
      const present = key.split(',').map(Number);
      present.forEach((c, i) => out.push([colours[c]!, i - (present.length - 1) / 2, path]));
    }
  }
  return out;
}

/** Draws each stretch of railway once, however many route variants run on it. */
export function mergeLines(shapes: Point[][]): Point[][] {
  const cells = new Map<string, Point[]>();
  const cell = ([x, y]: Point, dx = 0, dy = 0) =>
    `${Math.floor((x * METRES_LON) / SAME_TRACK) + dx},${Math.floor((y * METRES_LAT) / SAME_TRACK) + dy}`;
  const covered = (p: Point) => {
    for (const dx of [-1, 0, 1]) {
      for (const dy of [-1, 0, 1]) {
        if (cells.get(cell(p, dx, dy))?.some((q) => metres(p, q) <= SAME_TRACK)) return true;
      }
    }
    return false;
  };

  const lines: Point[][] = [];
  const length = (line: Point[]) => line.slice(1).reduce((sum, p, i) => sum + metres(line[i]!, p), 0);
  // the longest first, so main lines stay unbroken
  for (const shape of [...shapes].sort((a, b) => length(b) - length(a))) {
    const dense = shape.slice(0, 1);
    for (let i = 1; i < shape.length; i++) {
      const [a, b] = [shape[i - 1]!, shape[i]!];
      const steps = Math.ceil(metres(a, b) / STEP);
      for (let s = 1; s <= steps; s++) {
        dense.push([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]);
      }
    }
    const fresh = dense.map((p) => !covered(p));
    for (let start = 0; start < dense.length; start++) {
      if (!fresh[start]) continue;
      let end = start;
      while (fresh[end + 1]) end++;
      // one covered point each side joins the branch to the line it leaves
      const run = dense.slice(Math.max(0, start - 1), end + 2);
      // tiny slivers are only the two directions drifting apart
      if (length(run) > SAME_TRACK * 2) lines.push(simplify(run, 0.00006).map(round));
      start = end;
    }
    for (const p of dense) {
      const key = cell(p);
      const list = cells.get(key);
      if (list) list.push(p);
      else cells.set(key, [p]);
    }
  }
  return lines;
}

/** Convex hull, by the monotone chain method. */
function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point, a: Point, b: Point) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** A rounded shape reaching this far around the platforms. Not a building footprint. */
function outline(platforms: Point[], reach = 30): Point[] {
  const around = platforms.flatMap(([x, y]) =>
    Array.from({ length: 12 }, (_, i): Point => [
      x + (Math.cos((i * Math.PI) / 6) * reach) / METRES_LON,
      y + (Math.sin((i * Math.PI) / 6) * reach) / METRES_LAT,
    ]),
  );
  const ring = hull(around).map(round);
  return [...ring, ring[0]!];
}

export function railMap(
  shapes: RouteShape[],
  platforms: Platform[],
  ends: Set<string>,
  region: string,
): RailMap {
  const central = platforms.filter((p) => p.name === 'Central');
  const city: Point | undefined = central[0]?.at;
  const map: RailMap = {
    lines: colourLines(shapes, city), stations: [], platforms: [], outlines: [], hops: [], served: {}, days: {},
  };
  for (const [station, list] of Map.groupBy(platforms, (p) => p.station)) {
    const middle: Point = [
      list.reduce((sum, p) => sum + p.at[0], 0) / list.length,
      list.reduce((sum, p) => sum + p.at[1], 0) / list.length,
    ];
    const name = list[0]!.name;
    map.stations.push([name, ...round(middle), ends.has(station) ? 1 : 0, `${region}:${station}`]);
    map.outlines.push(outline(list.map((p) => p.at)));
    for (const p of list) if (p.platform) map.platforms.push([p.platform, ...round(p.at)]);
  }
  return map;
}

/** The piece of a route's path between each pair of its stops, in order. */
export function cutHops(shape: Point[], stops: Point[]): Point[][] {
  let from = 0;
  const at = stops.map((stop) => {
    let best = from;
    for (let i = from; i < shape.length; i++) {
      const distance = metres(shape[i]!, stop);
      if (distance < metres(shape[best]!, stop)) best = i;
      // once passed, do not jump to where a looping route comes by again
      else if (distance > 300 && metres(shape[best]!, stop) < 60) break;
    }
    return (from = best);
  });
  return stops.slice(1).map((stop, i) => {
    const piece = shape.slice(at[i], at[i + 1]! + 1);
    // no usable path: a straight line still shows the connection
    return (piece.length > 1 ? simplify(piece, 0.0001) : [stops[i]!, stop]).map(round);
  });
}

/**
 * Which lines use the track between each pair of neighbouring stations. A
 * through train belongs to one line before the city and another after it.
 */
export function lineHops(
  runs: { stations: string[]; city: number; before: string; after: string; services?: string[] }[],
  path: (from: string, to: string) => Point[] | undefined,
): {
  hops: RailMap['hops'];
  served: RailMap['served'];
  /** which services run over each hop, and call at each station */
  hopServices: Set<string>[];
  stationServices: Map<string, Set<string>>;
} {
  const trackServices = new Map<string, Set<string>>();
  const stationServices = new Map<string, Set<string>>();
  const pairKey = (a: string, b: string) => (a < b ? `${a}>${b}` : `${b}>${a}`);
  // the longest way anything stops its way from one station to another
  const between = new Map<string, string[]>();
  for (const { stations } of runs) {
    for (let i = 0; i < stations.length; i++) {
      for (let j = i + 2; j < stations.length; j++) {
        const key = pairKey(stations[i]!, stations[j]!);
        if ((between.get(key)?.length ?? 0) < j - i + 1) between.set(key, stations.slice(i, j + 1));
      }
    }
  }

  const pairs = new Map<string, Set<string>>();
  const served = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, key: string, line: string) =>
    map.set(key, (map.get(key) ?? new Set()).add(line));
  /** An express runs over the stopping track, so its line is counted on each part. */
  function ride(a: string, b: string, line: string, services: string[], depth = 0): void {
    const way = between.get(pairKey(a, b));
    if (!way || depth > 4) {
      for (const service of services) add(trackServices, pairKey(a, b), service);
      return void add(pairs, pairKey(a, b), line);
    }
    for (let i = 1; i < way.length; i++) ride(way[i - 1]!, way[i]!, line, services, depth + 1);
  }
  for (const { stations, city, before, after, services = [] } of runs) {
    for (const [i, station] of stations.entries()) {
      // the city station is on both
      if (city < 0 || i <= city) add(served, station, before);
      if (city < 0 || i >= city) add(served, station, after);
      for (const service of services) add(stationServices, station, service);
      if (i) ride(stations[i - 1]!, station, city < 0 || i <= city ? before : after, services);
    }
  }

  const hops: RailMap['hops'] = [];
  const hopServices: Set<string>[] = [];
  for (const [key, lines] of pairs) {
    const [a, b] = key.split('>') as [string, string];
    const found = path(a, b) ?? path(b, a);
    if (!found) continue;
    hops.push([[...lines].sort(), found]);
    hopServices.push(trackServices.get(key) ?? new Set());
  }
  return { hops, hopServices, stationServices, served: Object.fromEntries([...served].map(([s, lines]) => [s, [...lines].sort()])) };
}
