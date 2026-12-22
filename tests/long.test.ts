import { describe, expect, it } from 'vitest';
import { dayOffsets, formatDays } from '../src/long/days';
import { LINES, segments } from '../src/long/lines';
import places from '../src/long/places.json';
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

  it('has a position inside Queensland for every station, and a line for every service', () => {
    for (const { run } of runs) {
      for (const [name] of run.stops) {
        expect(places, String(name)).toHaveProperty([String(name)]);
      }
    }
    for (const [lon, lat] of Object.values(places)) {
      expect(lon).toBeGreaterThan(138);
      expect(lon).toBeLessThan(154);
      expect(lat).toBeGreaterThan(-29);
      expect(lat).toBeLessThan(-10);
    }
    expect(new Set(LINES.map((l) => l.service))).toEqual(new Set(data.services.map((s) => s.id)));
  });

  it('moves lines sideways only where they share the coast track', () => {
    const queensland = segments(LINES).filter((l) => l.name === 'Spirit of Queensland');
    expect(queensland.map((l) => [l.slot, l.stations[0]![0], l.stations.at(-1)![0]])).toEqual([
      [1.5, 'Brisbane', 'Rockhampton'],
      [0, 'Rockhampton', 'Cairns'],
    ]);
  });

  it('words the running days', () => {
    expect(formatDays('Daily')).toBe('Every day');
    expect(formatDays('Mon, Tue, Thu, Fri, Sat, Sun')).toBe('Every day except Wed');
    expect(formatDays('Tue, Sun')).toBe('Tue, Sun');
  });
});
