/** Usage: node scripts/check-live.ts <data folder>. Runs the Worker's join on the real feeds. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BusStopCell, LiveIndex, RailMap, Reach, RouteList, RouteMapFile } from '../src/live/types.ts';
import { lineName } from '../src/live/lines.ts';
import { reachable, scheduledStops } from '../src/map/journeys.ts';
import { board } from '../src/timetable/board.ts';
import { fileName, type RouteFile } from '../src/timetable/format.ts';
import { localNow } from '../src/timetable/time.ts';
import { counts, trains, vehiclesOf } from '../worker/live.ts';

const index = JSON.parse(await readFile(join(process.argv[2]!, 'live.json'), 'utf8')) as LiveIndex;
const get = async (name: string) =>
  new Uint8Array(
    await (await fetch(`https://gtfsrt.api.translink.com.au/api/realtime/SEQ/${name}`)).arrayBuffer(),
  );
const [positions, updates] = await Promise.all([get('VehiclePositions'), get('TripUpdates')]);

// processor time on a warm run, which is what Cloudflare limits
let list = trains(index, positions, updates);
for (let i = 0; i < 4; i++) list = trains(index, positions, updates);
const started = process.cpuUsage();
list = trains(index, positions, updates);
const ms = Math.round(process.cpuUsage(started).user / 1000);

const rail = await readFile(join(process.argv[2]!, 'rail.json'));
const map = JSON.parse(String(rail)) as RailMap;
const unnamed = [...new Set(list.filter((v) => lineName(v.routeId) === 'Train').map((v) => v.routeId))];
const summary = {
  trains: list.length,
  withNextStop: list.filter((v) => v.next).length,
  withTime: list.filter((v) => v.next?.time).length,
  unnamedRoutes: unnamed,
  warmDecodeMs: ms,
  railMapBytes: rail.length,
  lines: map.lines.length,
  stations: map.stations.length,
  platforms: map.platforms.length,
  colours: Object.fromEntries(Object.entries(Object.groupBy(map.lines, (l) => l[0])).map(([c, l]) => [c, l!.length])),
};
// the phone looks each live train up in these files to list its stops
const read = async <T>(path: string) => JSON.parse(await readFile(join(process.argv[2]!, path), 'utf8')) as T;
const reach = await read<Reach>('reach.json');
let listed = 0;
for (const v of list) {
  const route = await read<RouteFile>(`routes/${fileName(v.routeId)}.json`);
  if (scheduledStops(route, v.tripId, reach.stops)) listed++;
}
const central = map.stations.find((s) => s[0] === 'Central')![4];
const { date, seconds } = localNow(index.timeZone);
const day = await board(read, central, date, seconds, 86_400);
const ids = [...new Set(day.map((d) => d.routeId))];
const routes = new Map(
  await Promise.all(ids.map(async (id) => [id, await read<RouteFile>(`routes/${fileName(id)}.json`)] as const)),
);
const found = reachable(central, day, routes, reach);
const started2 = process.cpuUsage();
const allBuses = vehiclesOf(index, 'bus', positions);
const busMs = Math.round(process.cpuUsage(started2).user / 1000);
const routeList = await read<RouteList>('routelist.json');
let drawable = 0;
for (const v of allBuses) {
  const route = await read<RouteFile>(`routes/${fileName(v.routeId)}.json`);
  const map = await read<RouteMapFile>(`routemap/${fileName(v.routeId)}.json`);
  if (scheduledStops(route, v.tripId, {}) && (!v.stopId || v.stopId in map.stops)) drawable++;
}
console.log(`::notice title=buses::${JSON.stringify({
  live: allBuses.length,
  tripAndStopFound: drawable,
  routes: routeList.filter((r) => r[3] === 3).length,
  counts: counts(index, positions),
  payloadBytes: JSON.stringify(allBuses).length,
  ms: busMs,
})}`);
if (drawable < allBuses.length * 0.9) process.exitCode = 1;
const cellNames = await read<string[]>('busstops/index.json');
const cellSizes = await Promise.all(cellNames.map(async (c) => (await read<BusStopCell>(`busstops/${c}.json`)).length));
console.log(`::notice title=busstops::${JSON.stringify({
  stops: cellSizes.reduce((a, b) => a + b, 0),
  squares: cellNames.length,
  biggestSquare: Math.max(...cellSizes),
})}`);
const ferries = vehiclesOf(index, 'ferry', positions);
let ferryOk = 0;
const terminals = new Set<string>();
for (const r of routeList.filter((r) => r[3] === 4)) {
  const map = await read<RouteMapFile>(`routemap/${fileName(r[0])}.json`);
  Object.keys(map.stops).forEach((id) => terminals.add(id));
}
for (const v of ferries) {
  const route = await read<RouteFile>(`routes/${fileName(v.routeId)}.json`);
  if (scheduledStops(route, v.tripId, {})) ferryOk++;
}
console.log(`::notice title=ferries::${JSON.stringify({
  live: ferries.length,
  tripFound: ferryOk,
  routes: routeList.filter((r) => r[3] === 4).map((r) => r[1]),
  terminals: terminals.size,
})}`);
const trams = vehiclesOf(index, 'tram', positions);
let tramOk = 0;
for (const v of trams) {
  const route = await read<RouteFile>(`routes/${fileName(v.routeId)}.json`);
  if (scheduledStops(route, v.tripId, {})) tramOk++;
}
console.log(`::notice title=trams::${JSON.stringify({
  live: trams.length,
  tripFound: tramOk,
  routes: routeList.filter((r) => r[3] === 0).map((r) => r[1]),
  labels: trams.slice(0, 5).map((v) => v.label),
})}`);
console.log(`::notice title=station::${JSON.stringify({
  stopListsFound: `${listed}/${list.length}`,
  fromCentral: { departures: day.length, stations: found.stations.size, tracks: found.lines.length },
  reachBytes: (await readFile(join(process.argv[2]!, 'reach.json'))).length,
})}`);
console.log(`::notice title=live::${JSON.stringify(summary)}`);
if (!list.length || summary.withNextStop < list.length * 0.9) process.exit(1);
