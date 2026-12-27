/**
 * Joins the regional timetables to the main one. TransLink's IDs are unique
 * across regions, apart from a few stations two of them share. No file code here.
 */
import type { Row } from './split.ts';

export interface Feed {
  /** added to route names, so two towns' routes can be told apart */
  town: string;
  read(table: string): Iterable<Row> | AsyncIterable<Row>;
}

const IDS: Record<string, string> = { stops: 'stop_id', routes: 'route_id', trips: 'trip_id' };

export function merged(main: Feed['read'], others: Feed[]) {
  return async function* (table: string): AsyncIterable<Row> {
    const key = IDS[table];
    const seen = new Set<string>();
    for await (const row of main(table)) {
      if (key) seen.add(row[key]!);
      yield row;
    }
    for (const { town, read } of others) {
      for await (const row of read(table)) {
        if (key) {
          if (seen.has(row[key]!)) {
            // a shared station is the same place; a shared route or trip is a mistake
            if (table === 'stops') continue;
            throw new Error(`Two feeds use the ${key} ${row[key]}`);
          }
          seen.add(row[key]!);
        }
        yield table === 'routes' ? { ...row, route_long_name: `${row.route_long_name ?? ''} (${town})` } : row;
      }
    }
  };
}
