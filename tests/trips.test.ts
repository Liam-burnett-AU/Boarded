import { describe, expect, it } from 'vitest';
import {
  boardTime, endTime, finishTrip, localIso, monthStats, readBackup, toBackup, toCsv, type Call, type Trip,
} from '../src/trips/model';
import { restore, type TripStore } from '../src/trips/store';

// made up trips only
const call = (name: string, time: string, lat: number): Call => ({
  stopId: `seq:${name}`, stopName: name, platform: '1', time: `2026-12-22T${time}:00+10:00`, lat, lon: 153,
});
const started: Trip = {
  schemaVersion: 1, id: 'one', mode: 'train', routeName: 'Cleveland', vehicleLabel: '1722',
  gtfsTripId: 'seq:example', serviceDate: '2026-12-22', board: call('Start', '09:32', -27), alight: null,
  delaySeconds: 0, distanceMetres: 0, matchConfidence: null, confirmedByUser: true,
  calls: [call('Middle', '09:50', -27.01), call('End', '10:13', -27.02)],
};
const done = finishTrip(started, 1, '2026-12-22T10:13:00+10:00');

function memory(initial: Trip[] = []): TripStore {
  const map = new Map(initial.map((t) => [t.id, t]));
  return {
    all: async () => [...map.values()],
    save: async (t) => void map.set(t.id, t),
    remove: async (id) => void map.delete(id),
    clear: async () => map.clear(),
  };
}

describe('saved trips', () => {
  it('ends at the chosen stop, adds up the distance and drops the stop list', () => {
    expect(done.alight?.stopName).toBe('End');
    expect(done.distanceMetres).toBe(2220);
    expect(done).not.toHaveProperty('calls');
  });

  it('writes times in the region time zone', () => {
    const noon = Date.parse('2026-06-01T02:00:00Z');
    expect(localIso(noon, 'Australia/Brisbane')).toBe('2026-06-01T12:00:00+10:00');
    expect(localIso(noon, 'Australia/Adelaide')).toBe('2026-06-01T11:30:00+09:30');
  });

  it('does not turn an early finish into a day long trip', () => {
    const board = '2026-12-22T17:31:00+10:00';
    const zone = 'Australia/Brisbane';
    expect(endTime(board, '', Date.parse('2026-12-22T17:27:00+10:00'), zone)).toBe(board);
    expect(endTime(board, '18:05', 0, zone)).toBe('2026-12-22T18:05:00+10:00');
    expect(endTime('2026-12-22T23:50:00+10:00', '00:20', 0, zone)).toBe('2026-12-23T00:20:00+10:00');
  });

  it('never records getting on in the future', () => {
    const at = (t: string) => Date.parse(`2026-12-22T${t}:00+10:00`);
    const zone = 'Australia/Brisbane';
    expect(boardTime(at('17:31'), 0, at('17:27'), zone)).toBe('2026-12-22T17:27:00+10:00');
    expect(boardTime(at('17:31'), 120, at('17:50'), zone)).toBe('2026-12-22T17:33:00+10:00');
  });

  it('totals a month, leaving out the one under way', () => {
    const other = { ...done, id: 'two', routeName: '333' };
    const third = { ...done, id: 'three' };
    expect(monthStats([done, other, third, started], '2026-12')).toEqual({
      trips: 3, metres: 6660, seconds: 3 * 41 * 60, mostUsed: 'Cleveland',
    });
    expect(monthStats([done], '2027-01').trips).toBe(0);
  });

  it('makes a spreadsheet that cannot run a stop name as a formula', () => {
    const sneaky = { ...done, board: { ...done.board, stopName: '=1+1, "x"' } };
    expect(toCsv([sneaky])).toContain(`"'=1+1, ""x"""`);
    expect(toCsv([done]).split('\r\n')).toHaveLength(2);
  });
});

describe('backup and restore', () => {
  it('reads its own file back, counting anything damaged', () => {
    const text = toBackup([done, started], '2026-12-22T00:00:00Z');
    expect(readBackup(text)).toEqual({ trips: [done, started], damaged: 0 });
    const broken = JSON.parse(text);
    broken.trips.push({ id: 'bad', mode: 'rocket' });
    expect(readBackup(JSON.stringify(broken)).damaged).toBe(1);
  });

  it('refuses other files and newer versions', () => {
    expect(() => readBackup('nonsense')).toThrow('not a Boarded backup');
    expect(() => readBackup('{"trips":[]}')).toThrow('not a Boarded backup');
    expect(() => readBackup('{"app":"boarded","schemaVersion":99,"trips":[]}')).toThrow('newer version');
  });

  it('skips trips already saved', async () => {
    const store = memory([done]);
    expect(await restore(store, [done, { ...done, id: 'new' }, { ...done, id: 'new' }])).toBe(1);
    expect(await store.all()).toHaveLength(2);
  });
});
