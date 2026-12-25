import { describe, expect, it } from 'vitest';
import { boardedAt } from '../src/guess/analyse';
import { isNear, phoneSpeed, rank, reason, toPath, usable, type Candidate, type Sample } from '../src/guess/score';

// all made up: a railway running east from a point, with a road 120 m north of it
const START = 1_800_000_000;
const EAST = 1 / (111_000 * Math.cos((27 * Math.PI) / 180)); // degrees for one metre
const at = (east: number, north = 0) => ({ lat: -27 + north / 111_000, lon: 153 + east * EAST });
const line = (north = 0): [number, number][] => [[at(-2000, north).lon, at(0, north).lat], [at(6000, north).lon, at(0, north).lat]];

/** the phone, riding east at a steady speed, sampled every 3 seconds */
const phone = (speed: number, accuracy = 12): Sample[] =>
  Array.from({ length: 26 }, (_, i) => ({ t: START + i * 3, ...at(speed * i * 3), accuracy }));

/** a vehicle reporting every 15 seconds, starting `ahead` metres along */
const vehicle = (id: string, speed: number, ahead = 0, north = 0, mode: Candidate['mode'] = 'train'): Candidate => ({
  id,
  mode,
  reports: Array.from({ length: 6 }, (_, i) => ({ t: START + i * 15, ...at(ahead + speed * i * 15, north) })),
  path: line(north),
});

const NOW = START + 76;

describe('guess my ride', () => {
  it('picks your train over one going the other way on the same track', () => {
    const { verdict, ranked } = rank(
      [vehicle('other way', -20, 1500), vehicle('mine', 20, 40), vehicle('bus beside', 12, 0, 120, 'bus')],
      phone(20),
      NOW,
    );
    expect(ranked[0]!.candidate.id).toBe('mine');
    expect(verdict).toBe('strong');
    expect(reason(ranked[0]!)).toContain('heading the same way');
  });

  it('does not claim to know when two run nose to tail', () => {
    const { verdict, ranked } = rank([vehicle('first', 20, 60), vehicle('second', 20, -60)], phone(20), NOW);
    expect(verdict).toBe('close');
    expect(ranked).toHaveLength(2);
  });

  it('is never sure while you are standing still', () => {
    const { verdict } = rank([vehicle('waiting', 0, 10)], phone(0), NOW);
    expect(verdict).not.toBe('strong');
  });

  it('still finds your vehicle when its last report is old', () => {
    const old = vehicle('old', 20);
    old.reports = [{ t: START - 70, ...at(-1400) }, { t: START - 55, ...at(-1100) }];
    expect(isNear(old, phone(20), NOW)).toBe(true);
    expect(rank([old], phone(20), NOW).ranked[0]!.apart).toBeLessThan(2000);
  });

  it('leaves out vehicles far away or not heard from', () => {
    const gone = vehicle('gone', 20);
    gone.reports = [{ t: START - 600, ...at(0) }];
    expect(rank([vehicle('far', 0, 9000), gone], phone(20), NOW)).toEqual({ verdict: 'weak', ranked: [] });
  });

  it('ignores wild GPS readings, unless there is nothing better', () => {
    const mixed = [...phone(20), { t: START + 80, ...at(5000), accuracy: 900 }];
    expect(usable(mixed)).toHaveLength(26);
    expect(usable(phone(20, 120))).toHaveLength(26);
    expect(usable(phone(20, 900))).toEqual([]);
    expect(phoneSpeed(phone(20))).toBeCloseTo(20, 0);
  });

  it('measures how far a point is from a route', () => {
    expect(toPath(at(100, 75), line())).toBeCloseTo(75, 0);
  });

  it('takes the stop nearest where you started, but not one still ahead', () => {
    const stops = [at(-1000), at(0), at(900), at(2000)];
    expect(boardedAt({ stops, next: 2 } as never, at(30))).toBe(1);
    expect(boardedAt({ stops, next: 1 } as never, at(900))).toBe(0);
  });
});
