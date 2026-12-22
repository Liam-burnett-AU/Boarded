/** Usage: node scripts/check-live.ts <data folder>. Runs the Worker's join on the real feeds. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LiveIndex, RailMap, Reach } from '../src/live/types.ts';
import { lineName } from '../src/live/lines.ts';
import { reachable, scheduledStops } from '../src/map/journeys.ts';
import { board } from '../src/timetable/board.ts';
import { fileName, type RouteFile } from '../src/timetable/format.ts';
import { localNow } from '../src/timetable/time.ts';
import { trains } from '../worker/live.ts';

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
  if (scheduledStops(route, v.tripId, reach)) listed++;
}
const central = map.stations.find((s) => s[0] === 'Central')![4];
const { date, seconds } = localNow(index.timeZone);
const day = await board(read, central, date, seconds, 86_400);
const ids = [...new Set(day.map((d) => d.routeId))];
const routes = new Map(
  await Promise.all(ids.map(async (id) => [id, await read<RouteFile>(`routes/${fileName(id)}.json`)] as const)),
);
const found = reachable(central, day, routes, reach);
console.log(`::notice title=station::${JSON.stringify({
  stopListsFound: `${listed}/${list.length}`,
  fromCentral: { departures: day.length, stations: found.stations.size, tracks: found.lines.length },
  reachBytes: (await readFile(join(process.argv[2]!, 'reach.json'))).length,
})}`);
console.log(`::notice title=live::${JSON.stringify(summary)}`);
if (!list.length || summary.withNextStop < list.length * 0.9) process.exit(1);
