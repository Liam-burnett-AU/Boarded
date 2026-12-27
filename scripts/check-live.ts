/** Usage: node scripts/check-live.ts <data folder>. Runs the Worker's join on the real feeds. */
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { buildNetwork } from '../src/plan/network.ts';
import { planner } from '../src/plan/raptor.ts';
import type { PlanDay, PlanStops } from '../src/timetable/planfile.ts';
import { join } from 'node:path';
import type { BusStopCell, LiveIndex, RailMap, Reach, RouteList, RouteMapFile } from '../src/live/types.ts';
import { isNow, labelsOf } from '../src/alerts/match.ts';
import { closedRail, closures } from '../src/map/closures.ts';
import { continuesTo, lineName } from '../src/live/lines.ts';
import { reachable, scheduledStops } from '../src/map/journeys.ts';
import { board } from '../src/timetable/board.ts';
import { fileName, type RouteFile } from '../src/timetable/format.ts';
import { formatClock, localNow } from '../src/timetable/time.ts';
import { counts, currentAlerts, trains, vehiclesOf } from '../worker/live.ts';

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
const unmatched: string[] = [];
for (const v of allBuses) {
  const route = await read<RouteFile>(`routes/${fileName(v.routeId)}.json`);
  const map = await read<RouteMapFile>(`routemap/${fileName(v.routeId)}.json`);
  if (scheduledStops(route, v.tripId, {}) && (!v.stopId || v.stopId in map.stops)) drawable++;
  else unmatched.push(`${route.shortName} ${v.tripId}`);
}
console.log(`::notice title=buses::${JSON.stringify({
  live: allBuses.length,
  tripAndStopFound: drawable,
  routes: routeList.filter((r) => r[3] === 3).length,
  counts: counts(index, positions),
  payloadBytes: JSON.stringify(allBuses).length,
  ms: busMs,
  unmatched: unmatched.slice(0, 8),
})}`);
// TransLink adds unscheduled services on some days; only a collapse means we are wrong
if (drawable < allBuses.length * 0.9) console.log(`::warning title=buses::Only ${drawable} of ${allBuses.length} matched`);
if (drawable < allBuses.length * 0.6) process.exitCode = 1;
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
// plan some real trips, as the phone would
const planDate = localNow(index.timeZone).date;
const planStops = await read<PlanStops>('plan/stops.json');
const dayText = await readFile(join(process.argv[2]!, `plan/${planDate}.json`), 'utf8');
let clock = process.cpuUsage();
const network = buildNetwork(planStops, JSON.parse(dayText) as PlanDay);
const plan = planner(network);
const setupMs = Math.round(process.cpuUsage(clock).user / 1000);
const spot = (name: string) => {
  const s = network.stops.find((s) => s.name.startsWith(name))!;
  return { name: s.name, lat: s.lat, lon: s.lon };
};
for (const [from, to] of [['Chermside', 'Boggo Road station'], ['Cleveland station', 'Boggo Road station'], ['Carindale', 'Boggo Road station']] as const) {
  clock = process.cpuUsage();
  const found = plan(spot(from), spot(to), 8 * 3600);
  const ms = Math.round(process.cpuUsage(clock).user / 1000);
  const text = found.map((j) => {
    const legs = j.legs.map((l) => l.kind === 'walk'
      ? `walk ${Math.round((l.end - l.start) / 60)}m`
      : `${l.type === 2 ? lineName(l.routeId) : l.number} ${formatClock(l.start)} ${l.stops[0]!.name} -> ${formatClock(l.end)} ${l.stops.at(-1)!.name}`);
    return `${formatClock(j.start)}-${formatClock(j.end)}: ${legs.join(' | ')}`;
  });
  console.log(`::notice title=plan::${from} (${ms} ms)%0A${text.join('%0A')}`);
  if (!found.length) process.exitCode = 1;
}
console.log(`::notice title=planfile::${JSON.stringify({ bytes: dayText.length, gzip: gzipSync(dayText).length, stops: planStops.length, setupMs })}`);
const through = list.filter((v) => continuesTo(v.routeId, true));
console.log(`::notice title=through::${JSON.stringify({
  trains: through.length,
  onTheWayIn: through.filter((v) => v.beforeCity).length,
  examples: through.slice(0, 6).map((v) => `${v.label}: ${lineName(v.routeId, v.beforeCity)}${v.beforeCity ? `, then ${continuesTo(v.routeId, true)}` : ''} (next ${v.next?.name})`),
})}`);
const alertList = currentAlerts(index.region, await get('Alerts'), Date.now() / 1000);
console.log(`::notice title=alerts::${JSON.stringify({
  current: alertList.length,
  withTitle: alertList.filter((a) => a.title).length,
  withRoutes: alertList.filter((a) => a.routes.length).length,
  happeningNow: alertList.filter((a) => isNow(a, Date.now() / 1000)).length,
  sample: alertList.filter((a) => a.routes.length).slice(0, 3).map((a) => `${a.title} [${labelsOf(a).slice(0, 4)}]`),
})}`);
const shut = closures(alertList, Date.now() / 1000, new Map(map.stations.map((s) => [s[4], s[0]])));
const painted = closedRail(map, shut, localNow(index.timeZone).date);
console.log(`::notice title=closures::${JSON.stringify({
  lines: [...shut.lines],
  places: shut.places.size,
  redStretches: painted.tracks.length,
  redStations: painted.stations.map((s) => s[0]),
  allStretches: map.hops.length,
})}`);
console.log(`::notice title=station::${JSON.stringify({
  stopListsFound: `${listed}/${list.length}`,
  fromCentral: { departures: day.length, stations: found.stations.size, tracks: found.lines.length },
  reachBytes: (await readFile(join(process.argv[2]!, 'reach.json'))).length,
})}`);
console.log(`::notice title=live::${JSON.stringify(summary)}`);
if (!list.length || summary.withNextStop < list.length * 0.9) process.exit(1);
