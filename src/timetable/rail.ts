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
  shapes: Point[][],
  platforms: Platform[],
  ends: Set<string>,
  region: string,
): RailMap {
  const map: RailMap = { lines: mergeLines(shapes), stations: [], platforms: [], outlines: [] };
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
      if (metres(shape[i]!, stop) < metres(shape[best]!, stop)) best = i;
    }
    return (from = best);
  });
  return stops.slice(1).map((stop, i) => {
    const piece = shape.slice(at[i], at[i + 1]! + 1);
    // no usable path: a straight line still shows the connection
    return (piece.length > 1 ? simplify(piece, 0.0001) : [stops[i]!, stop]).map(round);
  });
}
