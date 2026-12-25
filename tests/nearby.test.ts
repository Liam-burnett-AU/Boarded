import { describe, expect, it } from 'vitest';
import { homeAlerts } from '../src/nearby/alerts';
import { arrivals } from '../src/nearby/arrivals';
import { usualTrip } from '../src/nearby/saved';
import { closest, groupStops } from '../src/nearby/stops';
import type { BoardEntry } from '../src/timetable/board';
import type { Trip } from '../src/trips/model';

const entry = (tripId: string, time: number): BoardEntry => ({
  time, serviceDate: '20261222', stopId: 'c', platform: '', routeId: 'r', headsign: 'End', tripId,
});
const vehicle = (tripId: string, stopId: string, delay: number | null = null) =>
  [tripId, { tripId, stopId, next: delay === null ? null : { delay } } as never] as const;

describe('departures still to come', () => {
  const calls = () => ['a', 'b', 'c', 'd'];
  it('keeps a late service a vehicle proves is coming, and drops ones that left', () => {
    const found = arrivals(
      [entry('late', 900), entry('gone', 1100), entry('silent', 900), entry('due', 1200), entry('delayed', 1100)],
      new Map([vehicle('late', 'a'), vehicle('gone', 'd'), vehicle('delayed', 'c', 300)]),
      calls,
      1000,
    );
    expect(found.map((a) => [a.tripId, a.expected, a.away])).toEqual([
      ['late', 1000, 2],
      ['due', 1200, null],
      ['delayed', 1400, 0],
    ]);
  });
});

describe('places', () => {
  const groups = groupStops([
    ['seq:1', 'Central station, platform 1', -27.4660, 153.0260],
    ['seq:2', 'Central station, platform 2', -27.4661, 153.0261],
    ['seq:3', 'Smith Street', -27.4700, 153.0300],
    ['seq:4', 'Jones Street', -27.4701, 153.0301],
    ['seq:5', 'Park Road', -27.4702, 153.0302],
    ['seq:6', 'Smith Street', -27.9, 153.4],
  ]);

  it('joins platforms, but not streets that share a name far apart', () => {
    expect(groups.map((g) => [g.name, g.ids.length])).toEqual([
      ['Central station', 2], ['Smith Street', 1], ['Jones Street', 1], ['Park Road', 1], ['Smith Street', 1],
    ]);
  });

  it('includes a walkable station even when other stops are closer', () => {
    const near = closest(groups, { lat: -27.47, lon: 153.03 });
    expect(near.map((g) => g.name)).toEqual(['Smith Street', 'Jones Street', 'Central station']);
    expect(closest(groups, { lat: -35, lon: 149 })).toEqual([]);
  });
});

describe('the usual trip', () => {
  const end = (stopId: string) => ({ stopId, stopName: stopId, platform: '', time: '', lat: 0, lon: 0 });
  const trip = (route: string, from: string) =>
    ({ routeName: route, board: end(from), alight: end('uq') }) as Trip;

  it('needs the same route from the same place twice', () => {
    expect(usualTrip([trip('M2', 'cc')])).toBeUndefined();
    expect(usualTrip([trip('333', 'x'), trip('M2', 'cc'), trip('M2', 'cc')])).toMatchObject({ route: 'M2', fromId: 'cc' });
  });
});

describe('alerts on the home screen', () => {
  const alert = (title: string, routes: string[], stops: string[] = [], from = 0) => ({
    id: title, title, text: '', url: '', effect: 8, routes, stops, periods: from ? [[from, 0] as [number, number]] : [],
  });
  const now = 1_000_000;

  it('shows my routes and stops, soon or now, with my stops first', () => {
    const found = homeAlerts(
      [
        alert('333 delays', ['seq:333-5']),
        alert('Weekend track work', ['seq:BRCL-5'], [], now + 86_400),
        alert('Next month', ['seq:333-5'], [], now + 30 * 86_400),
        alert('Elsewhere Street temporary stop closure', ['seq:333-5'], ['seq:other']),
        alert('My Street temporary stop closure', [], ['seq:mine']),
        alert('Someone else', ['seq:999-1']),
      ],
      new Set(['333', 'cleveland']),
      new Set(['seq:mine']),
      now,
    );
    expect(found.map((a) => a.title)).toEqual(['My Street temporary stop closure', '333 delays', 'Weekend track work']);
  });
});
