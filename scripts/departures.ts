/** Usage: npm run departures -- <data folder> <stop id> [YYYYMMDD] [HH:MM] [--json] */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { board } from '../src/timetable/board.ts';
import { fileName, type Manifest, type RouteFile } from '../src/timetable/format.ts';
import { formatClock, localNow, parseGtfsTime } from '../src/timetable/time.ts';

const args = process.argv.slice(2);
const json = args.includes('--json');
const [folder, stopId, dateArg, timeArg] = args.filter((a) => a !== '--json');
if (!folder || !stopId) throw new Error('Usage: departures <data folder> <stop id> [date] [time]');

const load = async <T>(path: string): Promise<T> =>
  JSON.parse(await readFile(join(folder, path), 'utf8')) as T;

const now = localNow((await load<Manifest>('manifest.json')).timeZone);
const date = dateArg || now.date;
const from = timeArg ? parseGtfsTime(`${timeArg}:00`) : now.seconds;

const entries = await board(load, stopId, date, from);
if (json) {
  console.log(JSON.stringify(entries.map((d) => [d.time, d.tripId.slice(d.tripId.indexOf(':') + 1)])));
} else {
  console.log(`Scheduled departures for ${stopId} on ${date} from ${formatClock(from)}`);
  console.log('time  | route | platform | to');
  for (const d of entries.slice(0, 30)) {
    const route = await load<RouteFile>(`routes/${fileName(d.routeId)}.json`);
    console.log(`${formatClock(d.time)} | ${route.shortName} | ${d.platform || '-'} | ${d.headsign}`);
  }
}
