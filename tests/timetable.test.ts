import { describe, expect, it } from 'vitest';
import type { RailMap, Reach } from '../src/live/types';
import { reachable, scheduledStops, stillToCome, withLive } from '../src/map/journeys';
import { board } from '../src/timetable/board';
import { colourLines, cutHops, mergeLines } from '../src/timetable/rail';
import { COLOURS, routeColours } from '../src/live/lines';
import { cellOf, cellsIn } from '../src/timetable/cells';
import { routeMap } from '../src/timetable/routemap';
import { fileName, type RouteFile, type StopFile } from '../src/timetable/format';
import { split, type Row } from '../src/timetable/split';
import { formatClock, localNow, parseGtfsTime, runsOn, type Service } from '../src/timetable/time';

// All made up. 22 December 2026 is a Tuesday.
function table(header: string, ...lines: string[]): Row[] {
  const keys = header.split(',');
  return lines.map((line) => Object.fromEntries(line.split(',').map((v, i) => [keys[i]!, v])));
}

const tables: Record<string, Row[]> = {
  calendar: table(
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'weekday,1,1,1,1,1,0,0,20261201,20261231',
  ),
  calendar_dates: table(
    'service_id,date,exception_type',
    'weekday,20261225,2',
    'holiday,20261225,1',
  ),
  stops: table(
    'stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station,platform_code',
    'station,Test station,-27.5,153,1,,',
    'p1,Test station platform 1,-27.5,153,0,station,1',
    'end,End,-27.6,153,0,,',
  ),
  routes: table('route_id,route_short_name,route_long_name,route_type', 'BRCL-1,T1,Test line,2'),
  trips: table(
    'trip_id,route_id,service_id,trip_headsign,shape_id',
    'day,BRCL-1,weekday,End,s1',
    'late,BRCL-1,weekday,End,s1',
    'xmas,BRCL-1,holiday,End,s1',
  ),
  stop_times: table(
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type',
    'day,09:00:00,09:00:00,p1,1,0',
    'day,09:09:00,09:10:00,end,2,0',
    'late,24:05:00,24:05:00,p1,1,0',
    'late,24:15:00,24:15:00,end,2,0',
    'xmas,10:00:00,10:00:00,p1,1,0',
    'xmas,10:10:00,10:10:00,end,2,0',
  ),
  shapes: table(
    'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
    's1,-27.600001,153,2',
    's1,-27.5,153,1',
  ),
};

async function build(blockAbove?: number) {
  const files = new Map<string, string>();
  await split({
    region: 'seq',
    timeZone: 'Australia/Brisbane',
    builtAt: '2026-12-22T00:00:00Z',
    ...(blockAbove !== undefined && { blockAbove }),
    read: (name) => tables[name] ?? [],
    write: (path, content) => files.set(path, JSON.stringify(content)),
  });
  const load = async <T>(path: string): Promise<T> => {
    const text = files.get(path);
    if (!text) throw new Error(`Missing ${path}`);
    return JSON.parse(text) as T;
  };
  return { files, load };
}

const at = (time: string) => parseGtfsTime(time);
const trips = (entries: { tripId: string }[]) => entries.map((e) => e.tripId);

describe('times past 24:00:00', () => {
  it('keeps the hours beyond a day, and shows clock time', () => {
    expect(at('24:00:00')).toBe(86400);
    expect(at('30:58:00')).toBe(111480);
    expect(formatClock(at('24:05:00'))).toBe('00:05');
    expect(() => at('9:75:00')).toThrow();
  });

  it("shows yesterday's late trip after midnight", async () => {
    const { load } = await build();
    const [entry, ...rest] = await board(load, 'p1', '20261223', 0, 1800);
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({ tripId: 'seq:late', serviceDate: '20261222', time: 300 });
  });

  it('shows the same trip before midnight on its own service day', async () => {
    const { load } = await build();
    const entries = await board(load, 'p1', '20261222', at('23:50:00'));
    expect(entries).toMatchObject([{ serviceDate: '20261222', time: at('24:05:00') }]);
  });

  it('does not invent a late trip after a day with no service', async () => {
    const { load } = await build();
    expect(await board(load, 'p1', '20261227', 0, 1800)).toEqual([]); // Sunday
  });
});

describe('calendar_dates exceptions', () => {
  const weekday: Service = {
    days: '1111100',
    start: '20261201',
    end: '20261231',
    added: ['20261226'],
    removed: ['20261225'],
  };

  it('removes and adds dates over the weekly pattern', () => {
    expect(runsOn(weekday, '20261224')).toBe(true);
    expect(runsOn(weekday, '20261225')).toBe(false);
    expect(runsOn(weekday, '20261226')).toBe(true); // Saturday, added
    expect(runsOn(weekday, '20261227')).toBe(false);
    expect(runsOn(weekday, '20270104')).toBe(false); // after the end date
  });

  it('swaps in the holiday service on the board, even with no calendar row', async () => {
    const { load } = await build();
    expect(trips(await board(load, 'p1', '20261225', at('08:00:00'), 3 * 3600))).toEqual(['seq:xmas']);
    expect(trips(await board(load, 'p1', '20261224', at('08:00:00'), 3 * 3600))).toEqual(['seq:day']);
  });
});

describe('split files', () => {
  it('prefixes every ID with the region', async () => {
    const { load } = await build();
    const route = await load<RouteFile>('routes/BRCL-1.json');
    expect(route.id).toBe('seq:BRCL-1');
    expect(route.patterns).toEqual([{ stops: ['seq:p1', 'seq:end'], shape: 'seq:s1' }]);
    expect(route.trips[0]?.slice(0, 2)).toEqual(['seq:day', 'seq:weekday']);
    expect(await load('shapes/BRCL-1.json')).toEqual({ 'seq:s1': [[-27.5, 153], [-27.6, 153]] });
  });

  it('keeps arrival times only where they differ from departures', async () => {
    const { load } = await build();
    const route = await load<RouteFile>('routes/BRCL-1.json');
    expect(route.profiles).toHaveLength(2);
    expect(route.profiles[0]).toEqual({ pattern: 0, departures: [0, 600], arrivals: [0, 540] });
    expect(route.profiles[1]).toEqual({ pattern: 0, departures: [0, 600] });
  });

  it('lists no departures from a last stop, and gathers a station from its platforms', async () => {
    const { load } = await build();
    expect((await load<StopFile>('stops/end.json')).departures).toEqual([]);
    const station = await board(load, 'station', '20261222', at('08:00:00'), 2 * 3600);
    expect(station).toMatchObject([{ tripId: 'seq:day', platform: '1' }]);
  });

  it('gives the same board when a busy stop is cut into blocks', async () => {
    const whole = await build();
    const cut = await build(1);
    expect((await cut.load<StopFile>('stops/p1.json')).blocks).toEqual([3, 8]);
    for (const [date, from] of [['20261222', '08:00:00'], ['20261223', '00:00:00'], ['20261222', '23:00:00']]) {
      expect(await board(cut.load, 'p1', date!, at(from!), 2 * 3600)).toEqual(
        await board(whole.load, 'p1', date!, at(from!), 2 * 3600),
      );
    }
  });

  it('draws each train line once, with its stations and platforms', async () => {
    const { load } = await build();
    const rail = await load<RailMap>('rail.json');
    expect(rail.lines).toEqual([[COLOURS.blue, 0, [[153, -27.6], [153, -27.5]]]]);
    expect(rail.stations).toEqual([
      ['Test station platform 1', 153, -27.5, 1, 'seq:station'],
      ['End', 153, -27.6, 1, 'seq:end'],
    ]);
    expect(rail.platforms).toEqual([['1', 153, -27.5]]);
    expect(rail.outlines).toHaveLength(2);
    expect(rail.outlines[0]![0]).toEqual(rail.outlines[0]!.at(-1));
  });

  it('merges parallel tracks and keeps a branch joined', () => {
    const main: [number, number][] = [[153, -27.5], [153, -27.52]];
    const backAgain: [number, number][] = [[153.0002, -27.52], [153.0002, -27.5]]; // 20 m over
    const branch: [number, number][] = [[153, -27.5], [153, -27.51], [153.01, -27.51]];
    const [first, second, ...rest] = mergeLines([main, backAgain, branch]);
    expect(rest).toEqual([]);
    expect(first).toEqual(main);
    expect(second![0]![0]).toBeCloseTo(153, 2); // starts on the main line
    expect(second!.at(-1)).toEqual([153.01, -27.51]);
  });

  it('writes a route ready to draw, one path for each direction', async () => {
    const { load } = await build();
    expect(await load('routelist.json')).toEqual([]); // the only route is a train
  });

  it('splits a through route at the city and puts shared track side by side', () => {
    const through: [number, number][] = [[153, -27.5], [153, -27.52], [153, -27.54]];
    const lines = colourLines(
      [
        { path: through, from: 'a', to: 'b' },
        { path: [[153, -27.52], [153, -27.54]], from: 'c', to: 'c' },
      ],
      [153, -27.52],
    );
    const at = (colour: string) =>
      lines.filter((l) => l[0] === colour).map((l) => [l[1], l[2][0]![1], l[2].at(-1)![1]]);
    // north of the city only the first colour; south of it two colours share
    expect(at('a')[0]![0]).toBe(0);
    expect(at('a')[0]![2]).toBe(-27.5);
    expect(at('b')[0]![0]).toBe(-0.5);
    expect(at('c')[0]![0]).toBe(0.5);
    expect(routeColours('seq:SHCL-1')).toEqual({ from: COLOURS.blue, to: COLOURS.blue });
    expect(routeColours('seq:BRDB-1').to).toBe(COLOURS.purple);
    expect(routeColours('seq:BRFG-1')).toEqual({ from: COLOURS.red, to: COLOURS.red });
  });

  it('lists a trip stop by stop, and where a station leads', async () => {
    const { load } = await build();
    const route = await load<RouteFile>('routes/BRCL-1.json');
    const reach = await load<Reach>('reach.json');
    expect(scheduledStops(route, 'seq:day', reach.stops)).toEqual([
      { id: 'seq:p1', stationId: 'seq:station', name: 'Test station platform 1', platform: '1', time: at('09:00:00') },
      { id: 'seq:end', stationId: 'seq:end', name: 'End', platform: '', time: at('09:09:00') },
    ]);
    expect(scheduledStops(route, 'seq:unknown', reach.stops)).toBeNull();

    const leaving = [{ routeId: 'seq:BRCL-1', tripId: 'seq:day' }];
    const routes = new Map([['seq:BRCL-1', route]]);
    const from = reachable('seq:station', leaving, routes, reach);
    expect([...from.stations]).toEqual(['seq:end']);
    expect(from.lines).toEqual([[[153, -27.5], [153, -27.6]]]);
    // nothing lies beyond the end of the line
    expect(reachable('seq:end', leaving, routes, reach).stations.size).toBe(0);
  });

  it('marks passed stops and adds live times', () => {
    const stops = ['A', 'B', 'C'].map((name, i) => ({ id: name, stationId: name, name, platform: '1', time: i }));
    const live = [{ id: 'other', name: 'B', platform: '2', time: 100, delay: 60 }];
    expect(withLive(stops, live, 1).map((s) => [s.passed, s.live?.platform])).toEqual([
      [true, undefined],
      [false, '2'],
      [false, undefined],
    ]);
    // the minute of delay at B carries on to C; the passed stop keeps its timetable time
    expect(withLive(stops, live, 1).map((s) => s.expected)).toEqual([0, 61, 62]);
  });

  it('keeps the busiest path and headsign for each direction of a bus route', () => {
    const file: RouteFile = {
      id: 'seq:333', shortName: '333', longName: 'Test', type: 3,
      patterns: [{ stops: ['seq:a', 'seq:b'], shape: '' }, { stops: ['seq:b', 'seq:a'], shape: '' }],
      profiles: [{ pattern: 0, departures: [0, 60] }, { pattern: 1, departures: [0, 60] }],
      trips: [['seq:out', 's', 0, 0, 'City'], ['seq:back', 's', 1, 90, 'Chermside']],
    };
    const stops = new Map(
      table('stop_id,stop_name,stop_lat,stop_lon', 'a,A,-27.4,153', 'b,B,-27.5,153').map((s) => [s.stop_id!, s]),
    );
    const map = routeMap('seq', file, (id) => ({ direction_id: id === 'back' ? '1' : '0' }), stops, new Map());
    expect(map.patternDirection).toEqual([0, 1]);
    expect(map.directions.map((d) => [d.id, d.headsign, d.stops])).toEqual([
      [0, 'City', ['seq:a', 'seq:b']],
      [1, 'Chermside', ['seq:b', 'seq:a']],
    ]);
    expect(map.directions[0]!.path).toEqual([[153, -27.4], [153, -27.5]]);
    expect(map.stops['seq:a']).toEqual(['A', 153, -27.4, '']);
    expect(Object.keys(map.hops).sort()).toEqual(['seq:a>seq:b', 'seq:b>seq:a']);
  });

  it('cuts a looping route at the first time it passes each stop', () => {
    // out along a street, round, and back past the same stop
    const loop: [number, number][] = [[153, -27], [153.01, -27], [153.02, -27], [153.02, -27.01], [153.01, -27.0001]];
    const [first, second] = cutHops(loop, [[153, -27], [153.01, -27], [153.02, -27]]);
    expect(first).toEqual([[153, -27], [153.01, -27]]);
    expect(second).toEqual([[153.01, -27], [153.02, -27]]);
  });

  it('files bus stops by map square', () => {
    expect(cellOf(153.025, -27.47)).toBe('1530_-275');
    expect(cellsIn(153.0, -27.5, 153.11, -27.45)).toEqual(['1530_-275', '1531_-275']);
    expect(cellsIn(153.02, -27.48, 153.03, -27.47)).toEqual(['1530_-275']);
  });

  it('keeps a late bus listed after its timetabled time, and drops ones that left', () => {
    const midnight = 1_000_000;
    const list = [
      { time: 1000, tripId: 'late' },
      { time: 1100, tripId: 'gone' },
      { time: 1300, tripId: 'quiet' },
      { time: 90_000, tripId: 'late' }, // tomorrow's run of the same trip
    ];
    const at = (time: number, delay: number) => [{ id: 's', name: '', platform: '', time: midnight + time, delay }];
    const shown = stillToCome(list, { late: at(1500, 500), gone: at(1100, 0) }, 's', 1200, midnight);
    expect(shown.map((d) => [d.tripId, d.expected, d.delay])).toEqual([
      ['quiet', 1300, null],
      ['late', 1500, 500],
      ['late', 90_000, null],
    ]);
  });

  it('makes safe file names', () => {
    expect(fileName('seq:place_romsta')).toBe('place_romsta');
    expect(fileName('seq:a/b c')).toBe('a~2fb~20c');
    expect(fileName('seq:..')).toBe('~2e~2e');
  });
});

it('reads the date and time in the region time zone', () => {
  const now = new Date('2026-12-22T14:30:00Z');
  expect(localNow('Australia/Brisbane', now)).toEqual({ date: '20261223', seconds: 1800 });
});
