import { describe, expect, it } from 'vitest';
import { finishTrip, type Trip } from '../src/trips/model';
import { slicePath, trainPath, tripLine } from '../src/trips/travel';

const end = (stopId: string, stopName: string, lon: number) => ({
  stopId, stopName, platform: '', time: '2026-12-01T09:00:00+10:00', lat: lon ? -27 : 0, lon,
});

describe('drawing past trips', () => {
  const hops = {
    'a>b': [[153, -27], [153.01, -27]] as [number, number][],
    'b>c': [[153.01, -27], [153.02, -27]] as [number, number][],
    'a>x': [[153, -27], [153, -26.9]] as [number, number][],
  };

  it('follows the track between stations, either way', () => {
    expect(trainPath(hops, 'a', 'c')).toHaveLength(4);
    expect(trainPath(hops, 'c', 'a')![0]).toEqual([153.02, -27]);
    expect(trainPath(hops, 'a', 'nowhere')).toBeNull();
  });

  it('cuts a route down to the part travelled, only in its own direction', () => {
    const route: [number, number][] = [[153, -27], [153.01, -27], [153.02, -27], [153.03, -27]];
    expect(slicePath(route, [153.01, -27], [153.02, -27])).toEqual([[153.01, -27], [153.02, -27]]);
    expect(slicePath(route, [153.02, -27], [153.01, -27])).toBeNull();
  });

  it('looks up trips typed in by hand, and leaves out what it cannot find', async () => {
    const load = async <T>(path: string) =>
      (path === 'plan/stops.json'
        ? [['s1', 'Roma Street station, platform 1', -27.46, 153.01], ['s2', 'Nambour station', -26.62, 152.96]]
        : []) as T;
    const typed = (from: string, to: string) =>
      ({ mode: 'long', routeName: 'x', board: end('', from, 0), alight: end('', to, 0) }) as Trip;
    expect(await tripLine(typed('Roma Street', 'Nambour'), load)).toEqual([[153.01, -27.46], [152.96, -26.62]]);
    expect(await tripLine(typed('Roma Street', 'Zzz'), load)).toBeNull();
  });

  it('keeps the stops passed when a trip is finished', () => {
    const trip = {
      board: end('a', 'A', 153), alight: null,
      calls: [end('b', 'B', 153.01), end('c', 'C', 153.02), end('d', 'D', 153.03)],
    } as unknown as Trip;
    expect(finishTrip(trip, 1, '2026-12-01T09:30:00+10:00').path).toEqual([[153, -27], [153.01, -27], [153.02, -27]]);
  });
});
