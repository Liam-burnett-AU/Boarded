/** Usage: node scripts/check-live.ts <data folder>. Runs the Worker's join on the real feeds. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LiveIndex } from '../src/live/types.ts';
import { lineName } from '../src/live/lines.ts';
import { trains } from '../worker/live.ts';

const index = JSON.parse(await readFile(join(process.argv[2]!, 'live.json'), 'utf8')) as LiveIndex;
const get = async (name: string) =>
  new Uint8Array(
    await (await fetch(`https://gtfsrt.api.translink.com.au/api/realtime/SEQ/${name}`)).arrayBuffer(),
  );
const [positions, updates] = await Promise.all([get('VehiclePositions'), get('TripUpdates')]);

const started = performance.now();
const list = trains(index, positions, updates);
const ms = Math.round(performance.now() - started);

const unnamed = [...new Set(list.filter((v) => lineName(v.routeId) === 'Train').map((v) => v.routeId))];
const summary = {
  trains: list.length,
  withNextStop: list.filter((v) => v.next).length,
  withTime: list.filter((v) => v.next?.time).length,
  unnamedRoutes: unnamed,
  decodeMs: ms,
};
console.log(`::notice title=live::${JSON.stringify(summary)}`);
if (!list.length || summary.withNextStop < list.length * 0.9) process.exit(1);
