// temporary: why do live bus stops show nothing?
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { board } from '../src/timetable/board.ts';
import { localNow } from '../src/timetable/time.ts';
const dir = process.argv[2]!;
const read = async <T>(p: string) => JSON.parse(await readFile(join(dir, p), 'utf8')) as T;
const { date, seconds } = localNow('Australia/Brisbane');
const cells = await read<string[]>('busstops/index.json');
const stops = (await Promise.all(cells.map((c) => read<[string, string, number, number, string[]][]>(`busstops/${c}.json`)))).flat();
let empty = 0;
const sample = stops.filter((_, i) => i % 25 === 0);
for (const s of sample) if (!(await board(read, s[0], date, seconds, 6 * 3600)).length) empty++;
const city = stops.filter((s) => Math.abs(s[2] - 153.025) < 0.004 && Math.abs(s[3] + 27.47) < 0.004).slice(0, 4);
const detail = [];
for (const s of city) {
  const file = await read<{ blocks?: number[]; departures?: unknown[] }>(`stops/${s[0].slice(4)}.json`);
  detail.push([s[1], s[4].slice(0, 4), file.blocks ?? file.departures?.length, (await board(read, s[0], date, seconds, 6 * 3600)).length]);
}
console.log(`::notice title=diagnose::${JSON.stringify({ date, seconds, sampled: sample.length, empty, detail })}`);
