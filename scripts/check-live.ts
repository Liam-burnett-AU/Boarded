/** Usage: node scripts/check-live.ts <data folder>. Runs the Worker's join on the real feeds. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LiveIndex, RailMap } from '../src/live/types.ts';
import { lineName } from '../src/live/lines.ts';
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
};
console.log(`::notice title=live::${JSON.stringify(summary)}`);
if (!list.length || summary.withNextStop < list.length * 0.9) process.exit(1);
