// temporary: why do live bus stops show nothing?
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { board } from '../src/timetable/board.ts';
import { addDays, formatClock, localNow, runsOn, type Service } from '../src/timetable/time.ts';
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

const services = await read<Record<string, Service>>('services.json');
const why = { noDeparturesAtAll: 0, noneToday: 0, noneInAnyNext7Days: 0, onlyEarlierToday: 0 };
const examples: unknown[] = [];
for (const s of sample) {
  if ((await board(read, s[0], date, seconds, 6 * 3600)).length) continue;
  const file = await read<{ blocks?: number[]; services?: string[]; departures?: [number, number, number][] }>(`stops/${s[0].slice(4)}.json`);
  const all = (file.departures ?? []).map((d) => [d[0], file.services![d[2]]!] as const);
  const today = all.filter(([, id]) => runsOn(services[id]!, date));
  const week = all.filter(([, id]) => [0, 1, 2, 3, 4, 5, 6].some((n) => runsOn(services[id]!, addDays(date, n))));
  if (!all.length) why.noDeparturesAtAll++;
  else if (!week.length) why.noneInAnyNext7Days++;
  else if (!today.length) why.noneToday++;
  else why.onlyEarlierToday++;
  if (examples.length < 4 && s[4].some((n) => /^\d{3}$/.test(n)))
    examples.push({ stop: s[0], routes: s[4], total: all.length, today: today.length,
      lastToday: today.length ? formatClock(Math.max(...today.map((t) => t[0]))) : null,
      services: [...new Set(all.map((a) => a[1]))].slice(0, 3).map((id) => [id, services[id]]) });
}
console.log(`::notice title=diagnose2::${JSON.stringify({ why, examples })}`);
