/**
 * Usage: npm run split -- <folder of unzipped GTFS .txt files> <output folder> [regions folder]
 * The regions folder holds one unzipped timetable for each code in regions.json.
 */
import { createReadStream, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import regions from '../regions.json' with { type: 'json' };
import { merged } from '../src/timetable/merge.ts';
import { parse } from 'csv-parse';
import { split, type Row } from '../src/timetable/split.ts';

// Cloudflare's free plan limits, with room left for the app itself
const MAX_FILES = 19_000;
const MAX_BYTES = 25 * 1024 * 1024;

const [input, output, extras] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: split-gtfs <input folder> <output folder>');

const optional = new Set(['feed_info', 'calendar', 'calendar_dates', 'shapes']);
const reader = (folder: string) =>
  async function* (table: string): AsyncIterable<Row> {
    const path = join(folder, `${table}.txt`);
    if (optional.has(table) && !existsSync(path)) return;
    yield* createReadStream(path).pipe(parse({ columns: true, bom: true, trim: true }));
  };
const others = Object.entries(regions)
  .filter(([code]) => extras && existsSync(join(extras, code)))
  .map(([code, town]) => ({ town, read: reader(join(extras!, code)) }));
const read = merged(reader(input), others);

rmSync(output, { recursive: true, force: true });
let files = 0;
let total = 0;
let largest = { path: '', bytes: 0 };
function write(path: string, content: unknown): void {
  const full = join(output!, path);
  mkdirSync(dirname(full), { recursive: true });
  const text = JSON.stringify(content);
  writeFileSync(full, text);
  const bytes = Buffer.byteLength(text);
  files += 1;
  total += bytes;
  if (bytes > largest.bytes) largest = { path, bytes };
}

// region and time zone belong to the data source; a second region adds its own
const counts = await split({
  region: 'seq',
  timeZone: 'Australia/Brisbane',
  builtAt: new Date().toISOString(),
  read,
  write,
});

const summary = { ...counts, files, totalBytes: total, largest };
console.log(JSON.stringify(summary));
if (files > MAX_FILES || largest.bytes > MAX_BYTES) {
  throw new Error(`Output is over Cloudflare's limits: ${JSON.stringify(summary)}`);
}
