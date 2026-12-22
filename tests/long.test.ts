import { describe, expect, it } from 'vitest';
import { dayOffsets, formatDays } from '../src/long/days';
import data from '../src/long/timetables.json';

describe('long distance timetables', () => {
  const runs = data.services.flatMap((s) => s.legs.flatMap((l) => l.runs.map((run) => ({ s, l, run }))));

  it('lists all seven services with a source and dates', () => {
    expect(data.services.map((s) => s.id)).toEqual([
      'tilt-train', 'spirit-of-queensland', 'spirit-of-the-outback', 'westlander', 'inlander', 'kuranda', 'gulflander',
    ]);
    expect(data.source).toMatch(/^https:\/\/www\.queenslandrailtravel\.com\.au\//);
    expect(data.effective).toBeTruthy();
  });

  it('has sensible times and days, and runs from and to the right places', () => {
    for (const { l, run } of runs) {
      for (const [, arrive, depart] of run.stops) {
        expect(arrive).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
        expect(String(depart)).toMatch(/^(([01]\d|2[0-3]):[0-5]\d)?$/);
      }
      expect(String(run.stops[0]![0])).toContain(l.from);
      expect(String(run.stops.at(-1)![0])).toContain(l.to);
      expect(run.days).toMatch(/^(Daily|(Mon|Tue|Wed|Thu|Fri|Sat|Sun)(, (Mon|Tue|Wed|Thu|Fri|Sat|Sun))*)$/);
      // no journey here is longer than three days; more would mean a typo
      expect(Math.max(...dayOffsets(run.stops))).toBeLessThan(3);
    }
  });

  it('counts the days of an overnight journey as published', () => {
    const cairns = runs.find((r) => r.run.train.startsWith('VC71'))!.run.stops;
    const days = dayOffsets(cairns);
    // leaves Monday afternoon and reaches Cairns the next evening
    expect(days.at(-1)).toBe(1);
    expect(days[cairns.findIndex((s) => s[0] === 'Rockhampton')]).toBe(1);
  });

  it('words the running days', () => {
    expect(formatDays('Daily')).toBe('Every day');
    expect(formatDays('Mon, Tue, Thu, Fri, Sat, Sun')).toBe('Every day except Wed');
    expect(formatDays('Tue, Sun')).toBe('Tue, Sun');
  });
});
