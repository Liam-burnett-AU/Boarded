/** Turns the GTFS tables into small files. Reading and writing are passed in. */
import {
  BLOCK_SECONDS,
  fileName,
  stopGroup,
  type Departure,
  type DepartureList,
  type RouteFile,
  type SearchIndex,
  type Services,
  type ShapeFile,
  type StopFile,
} from './format.ts';
import { lineName, OTHER, routeColours } from '../live/lines.ts';
import type { BusStopCell, LiveIndex, Reach, RouteList } from '../live/types.ts';
import { routeMap } from './routemap.ts';
import { cellOf } from './cells.ts';
import { cutHops, lineHops, railMap, type Platform } from './rail.ts';
import { planFiles } from './planfile.ts';
import { addDays, localNow, parseGtfsTime, runsOn } from './time.ts';

export type Row = Record<string, string>;

export interface SplitOptions {
  region: string;
  timeZone: string;
  builtAt: string;
  /** stops with more departures than this are cut into time blocks */
  blockAbove?: number;
  read(table: string): Iterable<Row> | AsyncIterable<Row>;
  write(path: string, content: unknown): void;
}

interface Visit {
  seq: number;
  stop: string;
  arrival: number;
  departure: number;
  boarding: boolean;
  headsign: string;
}

function required<T>(map: Map<string, T>, id: string, what: string): T {
  const value = map.get(id);
  if (value === undefined) throw new Error(`Unknown ${what}: ${id}`);
  return value;
}

export async function split(options: SplitOptions) {
  const { region, read, write, blockAbove = 3000 } = options;
  const prefix = (id: string) => (id ? `${region}:${id}` : '');

  async function all(table: string): Promise<Row[]> {
    const rows: Row[] = [];
    for await (const row of read(table)) rows.push(row);
    return rows;
  }

  const feed = (await all('feed_info'))[0];
  write('manifest.json', {
    region,
    timeZone: options.timeZone,
    builtAt: options.builtAt,
    feedVersion: feed?.feed_version ?? '',
  });

  const services: Services = {};
  const service = (id: string) =>
    (services[prefix(id)] ??= { days: '0000000', start: '', end: '', added: [], removed: [] });
  for (const c of await all('calendar')) {
    const s = service(c.service_id!);
    s.days = [c.monday, c.tuesday, c.wednesday, c.thursday, c.friday, c.saturday, c.sunday].join('');
    s.start = c.start_date!;
    s.end = c.end_date!;
  }
  for (const d of await all('calendar_dates')) {
    const s = service(d.service_id!);
    if (d.exception_type === '1') s.added.push(d.date!);
    else if (d.exception_type === '2') s.removed.push(d.date!);
  }
  write('services.json', services);

  const stops = new Map((await all('stops')).map((s) => [s.stop_id!, s]));
  const routes = new Map((await all('routes')).map((r) => [r.route_id!, r]));
  const trips = new Map((await all('trips')).map((t) => [t.trip_id!, t]));

  const index: SearchIndex = {
    stops: [...stops.values()].map((s) => [
      prefix(s.stop_id!),
      s.stop_name!,
      Number(s.stop_lat),
      Number(s.stop_lon),
      prefix(s.parent_station ?? ''),
      s.platform_code ?? '',
      s.location_type === '1' ? 1 : 0,
    ]),
    routes: [...routes.values()].map((r) => [
      prefix(r.route_id!),
      r.route_short_name ?? '',
      r.route_long_name ?? '',
      Number(r.route_type),
    ]),
  };
  write('search.json', index);

  const calls = new Map<string, Visit[]>();
  // share one string per distinct value: there are millions of rows
  const seen = new Map<string, string>();
  const shared = (text: string) => seen.get(text) ?? (seen.set(text, text), text);
  for await (const r of read('stop_times')) {
    let visits = calls.get(r.trip_id!);
    if (!visits) calls.set(r.trip_id!, (visits = []));
    const departure = r.departure_time || r.arrival_time;
    // GTFS allows untimed stops; TransLink has none, so fail rather than guess
    if (!departure) throw new Error(`Stop without a time in trip ${r.trip_id}`);
    visits.push({
      seq: Number(r.stop_sequence),
      stop: shared(r.stop_id!),
      arrival: parseGtfsTime(r.arrival_time || departure),
      departure: parseGtfsTime(departure),
      boarding: r.pickup_type !== '1',
      headsign: shared(r.stop_headsign ?? ''),
    });
  }

  interface Building {
    file: RouteFile;
    patterns: Map<string, number>;
    profiles: Map<string, number>;
    shapes: Set<string>;
  }
  const byRoute = new Map<string, Building>();
  const byStop = new Map<string, { time: number; trip: Row; headsign: string }[]>();

  for (const [tripId, visits] of calls) {
    visits.sort((a, b) => a.seq - b.seq);
    const trip = required(trips, tripId, 'trip');
    const routeId = trip.route_id!;
    let building = byRoute.get(routeId);
    if (!building) {
      const route = required(routes, routeId, 'route');
      building = {
        file: {
          id: prefix(routeId),
          shortName: route.route_short_name ?? '',
          longName: route.route_long_name ?? '',
          type: Number(route.route_type),
          patterns: [],
          profiles: [],
          trips: [],
        },
        patterns: new Map(),
        profiles: new Map(),
        shapes: new Set(),
      };
      byRoute.set(routeId, building);
    }

    const shape = trip.shape_id ?? '';
    if (shape) building.shapes.add(shape);
    const pattern = { stops: visits.map((v) => prefix(v.stop)), shape: prefix(shape) };
    const patternKey = JSON.stringify(pattern);
    let patternAt = building.patterns.get(patternKey);
    if (patternAt === undefined) {
      patternAt = building.file.patterns.push(pattern) - 1;
      building.patterns.set(patternKey, patternAt);
    }

    const start = visits[0]!.departure;
    const departures = visits.map((v) => v.departure - start);
    const arrivals = visits.map((v) => v.arrival - start);
    const differs = arrivals.some((a, i) => a !== departures[i]);
    const profile = { pattern: patternAt, departures, ...(differs && { arrivals }) };
    const profileKey = JSON.stringify(profile);
    let profileAt = building.profiles.get(profileKey);
    if (profileAt === undefined) {
      profileAt = building.file.profiles.push(profile) - 1;
      building.profiles.set(profileKey, profileAt);
    }
    building.file.trips.push([
      prefix(tripId),
      prefix(trip.service_id!),
      profileAt,
      start,
      trip.trip_headsign ?? '',
    ]);

    // nobody can depart from a trip's last stop
    for (const visit of visits.slice(0, -1)) {
      if (!visit.boarding) continue;
      let list = byStop.get(visit.stop);
      if (!list) byStop.set(visit.stop, (list = []));
      list.push({ time: visit.departure, trip, headsign: visit.headsign || (trip.trip_headsign ?? '') });
    }
  }
  calls.clear();

  const points = new Map<string, [number, number, number][]>();
  for await (const p of read('shapes')) {
    let list = points.get(p.shape_id!);
    if (!list) points.set(p.shape_id!, (list = []));
    const round = (text: string) => Math.round(Number(text) * 1e5) / 1e5;
    list.push([Number(p.shape_pt_sequence), round(p.shape_pt_lat!), round(p.shape_pt_lon!)]);
  }

  for (const { file, shapes } of byRoute.values()) {
    file.trips.sort((a, b) => a[3] - b[3]);
    write(`routes/${fileName(file.id)}.json`, file);
    const shapeFile: ShapeFile = {};
    for (const shape of shapes) {
      shapeFile[prefix(shape)] = (points.get(shape) ?? [])
        .sort((a, b) => a[0] - b[0])
        .map(([, lat, lon]) => [lat, lon]);
    }
    write(`shapes/${fileName(file.id)}.json`, shapeFile);
  }

  const RAIL = 2;
  const BUS = 3;
  const live: LiveIndex = { region, timeZone: options.timeZone, routes: {}, railStops: {} };
  for (const r of routes.values()) live.routes[r.route_id!] = Number(r.route_type);
  const railStops = new Set<string>();
  const ends = new Set<string>();
  const railShapes = new Map<string, { from: string; to: string }>();
  const stationOf = (id: string) => stops.get(id)!.parent_station || id;
  for (const [routeId, { file, shapes }] of byRoute) {
    if (live.routes[routeId] !== RAIL) continue;
    const colours = routeColours(routeId);
    // city-only services run on track that the real lines already cover
    if (colours.to !== OTHER) for (const shape of shapes) railShapes.set(shape, colours);
    for (const pattern of file.patterns) {
      for (const [at, prefixed] of pattern.stops.entries()) {
        const id = prefixed.slice(region.length + 1);
        const stop = required(stops, id, 'stop');
        live.railStops[id] = [
          stop.stop_name!.replace(/ station(, platform \w+)?$/i, ''),
          stop.platform_code ?? '',
        ];
        railStops.add(id);
        if (at === 0 || at === pattern.stops.length - 1) ends.add(stationOf(id));
      }
    }
  }
  const platforms = [...railStops].map((id): Platform => {
    const stop = stops.get(id)!;
    return {
      id,
      station: stationOf(id),
      name: live.railStops[id]![0],
      platform: stop.platform_code ?? '',
      at: [Number(stop.stop_lon), Number(stop.stop_lat)],
    };
  });
  const lines = [...railShapes].map(([shape, colours]) => ({
    ...colours,
    path: (points.get(shape) ?? [])
      .sort((a, b) => a[0] - b[0])
      .map(([, lat, lon]): [number, number] => [lon, lat]),
  }));
  write('live.json', live);

  const reach: Reach = { stops: {}, hops: {} };
  for (const p of platforms) reach.stops[prefix(p.id)] = [prefix(p.station), p.name, p.platform];
  const position = (id: string): [number, number] => [
    Number(stops.get(id)!.stop_lon),
    Number(stops.get(id)!.stop_lat),
  ];
  for (const [routeId, { file }] of byRoute) {
    if (live.routes[routeId] !== RAIL) continue;
    for (const pattern of file.patterns) {
      const ids = pattern.stops.map((s) => s.slice(region.length + 1));
      const keys = ids.slice(1).map((id, i) => `${prefix(stationOf(ids[i]!))}>${prefix(stationOf(id))}`);
      if (keys.every((key) => key in reach.hops)) continue;
      const shape = (points.get(pattern.shape.slice(region.length + 1)) ?? []).map(
        ([, lat, lon]): [number, number] => [lon, lat],
      );
      cutHops(shape, ids.map(position)).forEach((path, i) => (reach.hops[keys[i]!] ??= path));
    }
  }
  write('reach.json', reach);

  const runs = [...byRoute]
    .filter(([routeId]) => live.routes[routeId] === RAIL)
    .flatMap(([routeId, { file }]) => {
      const [before, after] = [true, false].map((b) => lineName(routeId, b).replace(/ line$/, ''));
      // city only services have no line of their own
      if (before === 'Train') return [];
      return file.patterns.map((pattern) => {
        const calls = pattern.stops.map((s) => reach.stops[s]!);
        const index = file.patterns.indexOf(pattern);
        return {
          stations: calls.map((c) => c[0]),
          city: calls.findIndex((c) => c[1] === 'Central'),
          before: before!,
          after: after!,
          services: [...new Set(file.trips.filter((t) => file.profiles[t[2]]!.pattern === index).map((t) => t[1]))],
        };
      });
    });
  const drawn = railMap(lines, platforms, ends, region);
  const { hops, served: servedBy, hopServices, stationServices } = lineHops(runs, (a, b) => reach.hops[`${a}>${b}`]);
  // so a part closed line can be told from the part still running
  const days: Record<string, { hops: string; stations: string }> = {};
  const from = localNow(options.timeZone, new Date(options.builtAt)).date;
  for (let i = -1; i < 8; i++) {
    const date = addDays(from, i);
    const flags = (sets: Set<string>[]) =>
      sets.map((set) => ([...set].some((id) => runsOn(services[id]!, date)) ? '1' : '0')).join('');
    days[date] = {
      hops: flags(hopServices),
      stations: flags(drawn.stations.map((s) => stationServices.get(s[4]) ?? new Set())),
    };
  }
  write('rail.json', { ...drawn, hops, served: servedBy, days });

  const served = new Map<string, Set<string>>();
  for (const [routeId, { file }] of byRoute) {
    if (live.routes[routeId] !== BUS) continue;
    for (const id of file.patterns.flatMap((p) => p.stops)) {
      const raw = id.slice(region.length + 1);
      served.set(raw, (served.get(raw) ?? new Set()).add(file.shortName));
    }
  }
  const cells = new Map<string, BusStopCell>();
  const byNumber = new Intl.Collator('en-AU', { numeric: true }).compare;
  for (const [id, numbers] of served) {
    const stop = stops.get(id)!;
    const [lon, lat] = [Number(stop.stop_lon), Number(stop.stop_lat)];
    const key = cellOf(lon, lat);
    let cell = cells.get(key);
    if (!cell) cells.set(key, (cell = []));
    cell.push([prefix(id), stop.stop_name!, lon, lat, [...numbers].sort(byNumber)]);
  }
  for (const [key, cell] of cells) write(`busstops/${key}.json`, cell);
  write('busstops/index.json', [...cells.keys()]);

  const list: RouteList = [];
  for (const [routeId, { file }] of byRoute) {
    if (live.routes[routeId] === RAIL) continue;
    list.push([file.id, file.shortName, file.longName, file.type]);
    write(
      `routemap/${fileName(file.id)}.json`,
      routeMap(region, file, (id) => required(trips, id, 'trip'), stops, points),
    );
  }
  const today = localNow(options.timeZone, new Date(options.builtAt)).date;
  planFiles(
    region,
    [...byRoute.values()].map((b) => b.file),
    services,
    (id) => {
      const s = required(stops, id, 'stop');
      return { name: s.stop_name!, lat: Number(s.stop_lat), lon: Number(s.stop_lon) };
    },
    today,
    write,
  );

  write('routelist.json', list.sort((a, b) => a[1].localeCompare(b[1], 'en-AU', { numeric: true })));

  const children = new Map<string, string[]>();
  for (const s of stops.values()) {
    if (!s.parent_station) continue;
    let list = children.get(s.parent_station);
    if (!list) children.set(s.parent_station, (list = []));
    list.push(prefix(s.stop_id!));
  }

  function departureList(rows: { time: number; trip: Row; headsign: string }[]): DepartureList {
    const tables = { routes: new Map<string, number>(), services: new Map<string, number>(), headsigns: new Map<string, number>() };
    const at = (table: Map<string, number>, value: string) =>
      table.get(value) ?? (table.set(value, table.size), table.size - 1);
    const departures = rows.map(
      ({ time, trip, headsign }): Departure => [
        time,
        at(tables.routes, prefix(trip.route_id!)),
        at(tables.services, prefix(trip.service_id!)),
        at(tables.headsigns, headsign),
        prefix(trip.trip_id!),
      ],
    );
    return {
      routes: [...tables.routes.keys()],
      services: [...tables.services.keys()],
      headsigns: [...tables.headsigns.keys()],
      departures,
    };
  }

  const groups = new Map<string, Record<string, StopFile>>();
  /** A file of its own, or a place in its group's file. */
  function writeStop(file: StopFile): void {
    const group = stopGroup(file.id);
    if (!group) return write(`stops/${fileName(file.id)}.json`, file);
    let files = groups.get(group);
    if (!files) groups.set(group, (files = {}));
    files[fileName(file.id)] = file;
  }

  for (const stop of stops.values()) {
    const id = stop.stop_id!;
    const rows = (byStop.get(id) ?? []).sort((a, b) => a.time - b.time);
    const file: StopFile = { id: prefix(id), name: stop.stop_name!, platform: stop.platform_code ?? '' };
    const platforms = children.get(id);
    if (platforms) file.children = platforms;

    if (rows.length <= blockAbove) {
      writeStop({ ...file, ...departureList(rows) });
      continue;
    }
    const blocks = Map.groupBy(rows, (r) => Math.floor(r.time / BLOCK_SECONDS));
    writeStop({ ...file, blocks: [...blocks.keys()] });
    for (const [block, list] of blocks) {
      write(`stops/${fileName(file.id)}/${block}.json`, departureList(list));
    }
  }

  for (const [group, files] of groups) write(`stops/g/${group}.json`, files);

  return { stops: stops.size, routes: byRoute.size, trips: trips.size };
}
