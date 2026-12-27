import { describe, expect, it } from 'vitest';
import { glide, glidePosition } from '../src/live/glide';
import { estimatePosition, isReplacement, runningTrips } from '../src/map/estimate';
import { afterTaken, toggleCommute, type SavedJourney } from '../src/plan/saved';
import type { RouteFile, Services } from '../src/timetable/format';
import { arrived, type Call, type Trip } from '../src/trips/model';

describe('smooth movement', () => {
  it('takes as long to slide as the vehicle took between reports', () => {
    const first = glide(undefined, [153, -27], 100, 0);
    const second = glide(first, [153.01, -27], 130, 1000);
    expect(second.length).toBe(30_000);
    expect(glidePosition(second, 16_000)[0]).toBeCloseTo(153.005);
  });

  it('never goes backwards for an older answer, nor restarts for the same one', () => {
    const moving = glide(glide(undefined, [153, -27], 100, 0), [153.01, -27], 130, 1000);
    expect(glide(moving, [153, -27], 100, 9000)).toBe(moving);
    expect(glide(moving, [153.01, -27], 130, 9000)).toBe(moving);
  });
});

describe('arriving', () => {
  const call = (stopId: string, time: string): Call => ({
    stopId, stopName: stopId, platform: '', time: `2026-12-27T${time}:00+10:00`, lat: -27, lon: 153,
  });
  const trip: Trip = {
    schemaVersion: 1, id: '1', mode: 'train', routeName: 'x', vehicleLabel: '', gtfsTripId: 't',
    serviceDate: '2026-12-27', board: call('a', '09:00'), alight: null, delaySeconds: 0, distanceMetres: 0,
    matchConfidence: null, confirmedByUser: true, calls: [call('b', '09:10'), call('c', '09:20')], gettingOff: 0,
    line: [], routeId: 'seq:r',
  };
  const at = (time: string) => Date.parse(`2026-12-27T${time}:00+10:00`);
  const zone = 'Australia/Brisbane';

  it('ends the trip at your stop, a few minutes after it is due', () => {
    expect(arrived(trip, at('09:11'), 0, undefined, zone)).toBeNull();
    const done = arrived(trip, at('09:14'), 0, 'c', zone)!;
    expect([done.alight?.stopName, done.alight?.time]).toEqual(['b', '2026-12-27T09:10:00+10:00']);
    expect(Object.keys(done)).not.toEqual(expect.arrayContaining(['calls']));
    expect(done).not.toHaveProperty('line');
  });

  it('waits while the vehicle has not got there, or the delay is long', () => {
    expect(arrived(trip, at('09:14'), 0, 'b', zone)).toBeNull();
    expect(arrived(trip, at('09:14'), 600, undefined, zone)).toBeNull();
  });

  it('leaves it alone once you say you are still on', () => {
    expect(arrived({ ...trip, stayOn: true }, at('12:00'), 0, undefined, zone)).toBeNull();
  });
});

describe('replacement buses', () => {
  const route: RouteFile = {
    id: 'seq:R1', shortName: 'R1', longName: 'Train Replacement Service', type: 3,
    patterns: [{ stops: ['a', 'b'], shape: '' }],
    profiles: [{ pattern: 0, departures: [0, 600] }],
    trips: [['today', 's', 0, 3600, 'B'], ['late', 's', 0, 86_100, 'B']],
  };
  const services: Services = { s: { days: '1111111', start: '20260101', end: '20271231', added: [], removed: [] } };
  const positions: Record<string, [number, number]> = { a: [153, -27], b: [153.1, -27] };

  it('finds the trips on the road, including ones that started yesterday', () => {
    expect(runningTrips(route, services, '20261227', 3900).map((t) => t.tripId)).toEqual(['today']);
    expect(runningTrips(route, services, '20261227', 100).map((t) => t.tripId)).toEqual(['late']);
    expect(runningTrips(route, services, '20261227', 3000, 900).map((t) => t.tripId)).toEqual(['today']);
    expect(runningTrips(route, services, '20261227', 9000)).toEqual([]);
  });

  it('places one part way between stops, along the road when known', () => {
    const trip = runningTrips(route, services, '20261227', 3900)[0]!;
    expect(estimatePosition(trip, 3900, (id) => positions[id], () => undefined)![0]).toBeCloseTo(153.05);
    const round: [number, number][] = [[153, -27], [153, -26.9], [153.1, -26.9], [153.1, -27]];
    const half = estimatePosition(trip, 3900, (id) => positions[id], () => round)!;
    expect(half[0]).toBeCloseTo(153.05);
    expect(half[1]).toBeCloseTo(-26.9);
  });

  it('knows which routes they are', () => {
    expect(isReplacement('Train Replacement Service')).toBe(true);
    expect(isReplacement('Caboolture Station - Nambour Station (Rail Bus)')).toBe(true);
    expect(isReplacement('City to Chermside')).toBe(false);
  });
});

describe('taken journeys', () => {
  const journey = (name: string): SavedJourney => ({ from: null, to: { name, lat: -27, lon: 153 } });

  it('removes a one off, keeps a commute and marks it for today', () => {
    const list = toggleCommute([journey('work'), journey('shops')], 'My location to work');
    const after = afterTaken(list, 'My location to shops', '20261227');
    expect(after.map((j) => j.to.name)).toEqual(['work']);
    expect(afterTaken(after, 'My location to work', '20261227')[0]?.takenOn).toBe('20261227');
  });
});
