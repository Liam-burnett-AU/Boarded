import { describe, expect, it } from 'vitest';
import { whereText } from '../src/plan/JourneyView';
import { pickRunning } from '../src/plan/live';
import { optionsFor } from '../src/plan/options';
import { joinHops } from '../src/plan/path';
import { arriveByPlanner } from '../src/plan/arrive';
import { planner, type Leg, type Network, type Pattern } from '../src/plan/raptor';
import { planFiles, type PlanDay, type PlanStops } from '../src/timetable/planfile';

// a made up town: stops about 2 km apart along one street, so none are a walk apart
const stops = ['home', 'a', 'b', 'c', 'd'].map((id, i) => ({ id, name: id, lat: -27, lon: 153 + i * 0.02 }));
const at = (i: number) => ({ name: `by ${stops[i]!.name}`, lat: -26.999, lon: stops[i]!.lon });
const line = (number: string, calls: number[], starts: number[], every = 300, extra: Partial<Pattern> = {}): Pattern => ({
  routeId: number,
  number,
  type: 3,
  stops: calls,
  trips: starts.map((start) => ({ id: `${number}-${start}`, start, offsets: calls.map((_, i) => i * every) })),
  ...extra,
});
const network: Network = {
  stops,
  patterns: [line('333', [1, 2], [1000, 2000, 3000]), line('T', [2, 3, 4], [1200, 1400, 2400]), line('slow', [1, 4], [1000], 3000)],
};
const names = (legs: { kind: string; number?: string }[]) => legs.map((l) => l.number ?? l.kind);

describe('journey planner', () => {
  it('walks to a bus, changes to a train and walks to the end', () => {
    const [best] = planner(network)(at(1), at(4), 800);
    expect(names(best!.legs)).toEqual(['walk', '333', 'T', 'walk']);
    const [bus, train] = [best!.legs[1]!, best!.legs[2]!];
    expect([bus.start, bus.end]).toEqual([1000, 1300]);
    // the 1200 train left before the bus arrived, so the 1400 one is caught
    expect([train.start, train.end]).toEqual([1400, 2000]);
    expect(train.kind === 'ride' && train.stops.map((s) => s.id)).toEqual(['b', 'c', 'd']);
  });

  it('also offers fewer changes and the next service, but not the pointless', () => {
    const found = planner(network)(at(1), at(4), 800);
    expect(found.map((j) => names(j.legs.filter((l) => l.kind === 'ride')))).toEqual([['333', 'T'], ['333', 'T'], ['slow']]);
    expect(found[1]!.legs[1]!.start).toBe(2000);
  });

  it('leaves in time for the vehicle rather than straight away', () => {
    const [best] = planner(network)(at(1), at(4), 0);
    expect(best!.start).toBeGreaterThan(700);
    expect(best!.start).toBeLessThan(1000);
  });

  it('offers nothing once the last service has gone, and walking when close', () => {
    expect(planner(network)(at(1), at(4), 9000)).toEqual([]);
    const close = planner(network)(at(1), { name: 'next door', lat: -27.005, lon: stops[1]!.lon }, 9000);
    expect(names(close[0]!.legs)).toEqual(['walk']);
  });

  it('keeps long distance trains for long trips', () => {
    const long = planner({ stops, patterns: [line('long', [1, 4], [1000], 300, { minimum: 150_000 })] });
    expect(long(at(1), at(4), 800)).toEqual([]);
  });
});

describe('where the vehicle is', () => {
  const ride = planner(network)(at(1), at(4), 800)[0]!.legs[1] as Extract<Leg, { kind: 'ride' }>;
  const live = (away: number | null) => ({ running: [], vehicle: {} as never, away, late: null, lateOff: null });
  it('counts stops, and only says it has left around departure time', () => {
    expect(whereText(ride, live(3), 900)).toBe('Your bus is 3 stops away');
    expect(whereText(ride, live(0), 900)).toBe('Your bus is arriving at your stop');
    expect(whereText(ride, live(-1), 500)).toBe('Your bus is on its way');
    expect(whereText(ride, live(-1), 1000)).toBe('Your bus has left this stop');
    expect(whereText(ride, null, null)).toBe('Timetable times');
  });
});

describe('the map of a journey', () => {
  const found = planner(network)(at(1), at(4), 800)[0]!;
  const train = found.legs[2] as Extract<Leg, { kind: 'ride' }>;

  it('follows the known path between stops, straight where there is none', () => {
    const path = joinHops(train.stops, (a) => (a === 'b' ? [[1, 1], [2, 2], [3, 3]] : undefined));
    expect(path).toEqual([[1, 1], [2, 2], [3, 3], [153.06, -27], [153.08, -27]]);
  });

  it('counts every service going your way, and picks the one to catch', () => {
    const options = optionsFor(network, train);
    expect([...options.keys()]).toEqual(['T-1200', 'T-1400', 'T-2400']);
    const vehicle = (tripId: string, stopId: string) => ({ id: tripId, tripId, stopId }) as never;
    const running = pickRunning(
      [vehicle('T-1200', 'c'), vehicle('T-1400', 'a'), vehicle('T-2400', 'a'), vehicle('other', 'a')],
      options,
      'T-1400',
      new Map(),
      1300,
    );
    expect(running.map((r) => [r.vehicle.tripId, r.passed, r.next])).toEqual([
      ['T-1200', true, false],
      ['T-1400', false, true],
      ['T-2400', false, false],
    ]);
  });
});

describe('a busy line', () => {
  it('shows only the next few and the last gone', () => {
    const options = new Map(
      Array.from({ length: 20 }, (_, i) => [`t${i}`, { type: 2, number: 'T', time: i * 100, boardAt: 1, calls: ['a', 'b', 'c'] }]),
    );
    const vehicles = [...options.keys()].map((id, i) => ({ id, tripId: id, stopId: i < 8 ? 'c' : 'a' }) as never);
    const shown = pickRunning(vehicles, options, 't15', new Map(), 800);
    expect(shown.map((r) => r.vehicle.tripId)).toEqual(['t7', 't6', 't8', 't9', 't10', 't11', 't15']);
    expect(shown.filter((r) => r.next).map((r) => r.vehicle.tripId)).toEqual(['t15']);
  });
});

describe('day files', () => {
  it('holds the trips of one day, with the ends of the days either side', () => {
    const files = new Map<string, unknown>();
    const service = (days: string) => ({ days, start: '20260101', end: '20271231', added: [], removed: [] });
    planFiles(
      'seq',
      [{
        id: 'seq:r', shortName: '1', longName: '', type: 3,
        patterns: [{ stops: ['seq:a', 'seq:b'], shape: '' }],
        profiles: [{ pattern: 0, departures: [0, 1800] }],
        trips: [
          ['seq:mondayLate', 'seq:monday', 0, 85500, ''], // 23:45, arrives after midnight
          ['seq:tuesday', 'seq:tuesday', 0, 3600, ''],
          ['seq:wednesdayEarly', 'seq:wednesday', 0, 1800, ''],
        ],
      }],
      { 'seq:monday': service('1000000'), 'seq:tuesday': service('0100000'), 'seq:wednesday': service('0010000') },
      (id) => ({ name: id.toUpperCase(), lat: -27, lon: 153 }),
      '20261222', // a Tuesday
      (path, content) => files.set(path, content),
    );
    const day = files.get('plan/20261222.json') as PlanDay;
    expect(day.patterns[0]!.trips.map((t) => [t[2], t[0]])).toEqual([
      ['mondayLate', -900],
      ['tuesday', 3600],
      ['wednesdayEarly', 88200],
    ]);
    expect(files.get('plan/stops.json') as PlanStops).toEqual([['seq:a', 'A', -27, 153], ['seq:b', 'B', -27, 153]]);
  });
});

describe('arrive by', () => {
  const names = (legs: Leg[]) => legs.map((l) => (l.kind === 'ride' ? l.number : l.kind));

  it('finds the latest way there in time, the right way round', () => {
    const [best] = arriveByPlanner(network)(at(1), at(4), 2200);
    expect(names(best!.legs)).toEqual(['walk', '333', 'T', 'walk']);
    const [bus, train] = [best!.legs[1], best!.legs[2]] as Extract<Leg, { kind: 'ride' }>[];
    // the 1400 train is the last to arrive by 2200, and the 1000 bus makes it
    expect([bus!.start, bus!.end, train!.start, train!.end]).toEqual([1000, 1300, 1400, 2000]);
    expect(train!.stops.map((s) => [s.id, s.time])).toEqual([['b', 1400], ['c', 1700], ['d', 2000]]);
    expect([train!.boardAt, train!.calls, train!.towards]).toEqual([0, ['b', 'c', 'd'], 'd']);
    expect(best!.end).toBeLessThanOrEqual(2200);
    expect(best!.start).toBeLessThan(1000);
  });

  it('keeps the boarding position when joining a service part way', () => {
    const [ride] = arriveByPlanner(network)(at(3), at(4), 3100).flatMap((j) => j.legs.filter((l) => l.kind === 'ride'));
    expect([ride!.kind === 'ride' && ride.boardAt, ride!.kind === 'ride' && ride.stops.length]).toEqual([1, 2]);
  });

  it('has nothing when you would need to arrive before the first service', () => {
    expect(arriveByPlanner(network)(at(1), at(4), 500)).toEqual([]);
  });
});
