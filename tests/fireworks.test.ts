import { describe, expect, it } from 'vitest';
import { arriveBy, showTime } from '../src/fireworks/plan';
import areas from '../src/fireworks/shows.json';

describe('fireworks', () => {
  it('asks to arrive early, including before midnight', () => {
    expect(arriveBy('19:45')).toBe('2026-12-31T19:00');
    expect(arriveBy('00:00')).toBe('2026-12-31T23:15');
    expect([showTime('19:45'), showTime('21:00'), showTime('00:00')]).toEqual(['7:45pm', '9pm', 'Midnight']);
  });

  it('has a time for every show, and places only inside Queensland', () => {
    for (const show of areas.flatMap((a) => a.shows)) {
      expect(show.times.length).toBeGreaterThan(0);
      if (show.lat !== undefined) {
        expect(show.lat).toBeGreaterThan(-29);
        expect(show.lat).toBeLessThan(-16);
        expect(show.lon).toBeGreaterThan(138);
      }
    }
  });
});
