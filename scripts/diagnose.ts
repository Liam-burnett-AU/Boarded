// temporary: how are rail replacement buses described?
import { createReadStream } from 'node:fs';
import { parse } from 'csv-parse';
const rows = async (t: string) => {
  const list: Record<string, string>[] = [];
  for await (const r of createReadStream(`${process.argv[2]}/${t}.txt`).pipe(parse({ columns: true, bom: true, trim: true }))) list.push(r);
  return list;
};
const routes = await rows('routes');
const types: Record<string, number> = {};
for (const r of routes) types[r.route_type!] = (types[r.route_type!] ?? 0) + 1;
const odd = routes.filter((r) => /^R/i.test(r.route_short_name!) || /replac|rail ?bus/i.test(`${r.route_long_name} ${r.route_desc}`));
const trips = await rows('trips');
const stops = new Map((await rows('stops')).map((s) => [s.stop_id!, s.stop_name!]));
console.log(`::notice title=types::${JSON.stringify(types)}`);
console.log(`::notice title=odd::${JSON.stringify(odd.slice(0, 40).map((r) => [r.route_id, r.route_short_name, r.route_type, r.route_long_name, trips.filter((t) => t.route_id === r.route_id).length]))}`);
const r365 = routes.find((r) => r.route_short_name === 'R365') ?? odd[0];
if (r365) {
  const mine = trips.filter((t) => t.route_id === r365.route_id).slice(0, 2);
  const calls: string[] = [];
  for await (const r of createReadStream(`${process.argv[2]}/stop_times.txt`).pipe(parse({ columns: true, bom: true, trim: true }))) {
    if (r.trip_id === mine[0]?.trip_id) calls.push(`${r.stop_sequence}:${r.stop_id}:${stops.get(r.stop_id)}:${r.departure_time}:p${r.pickup_type}`);
  }
  console.log(`::notice title=sample::${JSON.stringify({ route: r365, trip: mine[0], calls })}`);
}
