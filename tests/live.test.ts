import { describe, expect, it } from 'vitest';
import { continuesTo, lineName } from '../src/live/lines';
import { between, delayText, opacityForAge } from '../src/live/motion';
import type { LiveIndex } from '../src/live/types';
import { simplify } from '../src/timetable/simplify';
import { counts, trains, vehiclesOf } from '../worker/live';

// a tiny protobuf writer, to make up feeds
function varint(value: number): number[] {
  let v = BigInt.asUintN(64, BigInt(value));
  const out: number[] = [];
  do {
    out.push(Number(v & 127n) | (v > 127n ? 128 : 0));
    v >>= 7n;
  } while (v);
  return out;
}
const int = (field: number, value: number) => [...varint(field * 8), ...varint(value)];
const msg = (field: number, ...parts: number[][]) => {
  const body = parts.flat();
  return [...varint(field * 8 + 2), ...varint(body.length), ...body];
};
const str = (field: number, value: string) => msg(field, [...new TextEncoder().encode(value)]);
const float = (field: number, value: number) => [
  ...varint(field * 8 + 5),
  ...new Uint8Array(new Float32Array([value]).buffer),
];
const bytes = (...parts: number[][]) => new Uint8Array(parts.flat());

const vehicle = (trip: string, route: string, label: string) =>
  msg(2, str(1, label), msg(4,
    msg(1, str(1, trip), str(5, route)),
    msg(2, float(1, -27.5), float(2, 153.1)),
    int(3, 4),
    int(5, 1_800_000_000),
    str(7, 'p1'),
    msg(8, str(1, `v${label}`), str(2, label)),
  ));

const index: LiveIndex = {
  region: 'seq',
  timeZone: 'Australia/Brisbane',
  routes: { 'SHCL-1': 2, '130-1': 3 },
  railStops: { p1: ['Cannon Hill', '1'], p2: ['Cannon Hill', '2'] },
};
const positions = bytes(msg(1, str(1, '2.0')), vehicle('t1', 'SHCL-1', '1722'), vehicle('t2', '130-1', '9'));

describe('live trains', () => {
  it('keeps trains only, with the live platform, arrival and a negative delay', () => {
    const updates = bytes(msg(2, str(1, 'a'), msg(3,
      msg(1, str(1, 't1')),
      msg(2, int(1, 3), str(4, 'p1')),
      msg(2, int(1, 4), msg(2, int(1, -90), int(2, 1_800_000_100)), str(4, 'p2')),
    )));
    expect(trains(index, positions, updates)).toEqual([
      {
        id: 'seq:v1722',
        label: '1722',
        routeId: 'seq:SHCL-1',
        tripId: 'seq:t1',
        lat: -27.5,
        lon: expect.closeTo(153.1, 4),
        time: 1_800_000_000,
        stopId: 'seq:p1',
        next: { name: 'Cannon Hill', platform: '2', time: 1_800_000_100, delay: -90 },
      },
    ]);
  });

  it('still shows trains when delays are unavailable', () => {
    expect(trains(index, positions, null)[0]?.next).toEqual({
      name: 'Cannon Hill', platform: '1', time: null, delay: null,
    });
  });

  it('lists buses without delays, on one route if asked, and counts each mode', () => {
    expect(vehiclesOf(index, 'bus', positions).map((v) => [v.label, v.stopId, v.next])).toEqual([['9', 'seq:p1', null]]);
    expect(vehiclesOf(index, 'bus', positions, 'seq:130-1')).toHaveLength(1);
    expect(vehiclesOf(index, 'bus', positions, 'seq:other')).toEqual([]);
    expect(counts(index, positions)).toEqual({ train: 1, bus: 1 });
    const river = { ...index, routes: { ...index.routes, '130-1': 4 } };
    expect(vehiclesOf(river, 'ferry', positions).map((v) => v.label)).toEqual(['9']);
    expect(vehiclesOf(river, 'bus', positions)).toEqual([]);
    const coast = { ...index, routes: { ...index.routes, '130-1': 0 } };
    expect(vehiclesOf(coast, 'tram', positions).map((v) => v.label)).toEqual(['9']);
    expect(vehiclesOf(coast, 'ferry', positions)).toEqual([]);
  });

  it('knows when a train has yet to reach the city', () => {
    const city = { ...index, railStops: { ...index.railStops, c: ['Central', '1'] as [string, string] } };
    const updates = (sequence: number) =>
      bytes(msg(2, str(1, 'a'), msg(3, msg(1, str(1, 't1')), msg(2, int(1, sequence), str(4, 'c')))));
    // the train is heading to stop number 4
    expect(trains(city, positions, updates(9))[0]?.beforeCity).toBe(true);
    expect(trains(city, positions, updates(2))[0]?.beforeCity).toBeUndefined();
    expect(lineName('seq:CLDB-5', true)).toBe('Cleveland line');
    expect(lineName('seq:CLDB-5')).toBe('Doomben line');
    expect(continuesTo('seq:CLDB-5', true)).toBe('Doomben');
    expect(continuesTo('seq:CLDB-5', false)).toBeNull();
    expect(continuesTo('seq:BRCL-5', true)).toBeNull();
    expect(lineName('seq:BRCL-5', true)).toBe('Cleveland line');
  });

  it('rejects a cut off feed', () => {
    expect(() => trains(index, positions.subarray(0, positions.length - 3), null)).toThrow();
  });
});

describe('map behaviour', () => {
  it('never moves a train past its last report', () => {
    expect(between([153, -27], [153.01, -27], 0.5)[0]).toBeCloseTo(153.005);
    expect(between([153, -27], [153.01, -27], 4)).toEqual([153.01, -27]);
    expect(between([153, -27], [154, -27], 0)).toEqual([154, -27]);
  });
  it('fades after 2 minutes and hides after 10', () => {
    expect([30, 121, 601].map(opacityForAge)).toEqual([1, 0.45, 0]);
  });
  it('words delays and line names', () => {
    expect([null, 20, 360, -120].map(delayText)).toEqual([
      'No delay information', 'On time', '6 min late', '2 min early',
    ]);
    expect(lineName('seq:SHCL-1')).toBe('Cleveland line');
    expect(lineName('seq:VLBD-1')).toBe('Airport line');
    expect(lineName('seq:CLBR-1')).toBe('Cleveland line');
    expect(lineName('seq:odd')).toBe('Train');
  });
  it('simplifies straight runs but keeps corners', () => {
    expect(simplify([[0, 0], [1, 0], [2, 0], [2, 2]], 0.001)).toEqual([[0, 0], [2, 0], [2, 2]]);
  });
});
