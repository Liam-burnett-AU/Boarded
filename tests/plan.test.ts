import { describe, expect, it } from 'vitest';
import { whereText } from '../src/plan/JourneyView';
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
  const live = (away: number | null) => ({ vehicle: {} as never, away, late: null, lateOff: null });
  it('counts stops, and only says it has left around departure time', () => {
    expect(whereText(ride, live(3), 900)).toBe('Your bus is 3 stops away');
    expect(whereText(ride, live(0), 900)).toBe('Your bus is arriving at your stop');
    expect(whereText(ride, live(-1), 500)).toBe('Your bus is on its way');
    expect(whereText(ride, live(-1), 1000)).toBe('Your bus has left this stop');
    expect(whereText(ride, null, null)).toBe('Timetable times');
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
