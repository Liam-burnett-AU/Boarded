import { describe, expect, it } from 'vitest';
import type { Alert, RailMap } from '../src/live/types';
import { sortAlerts, startsAt } from '../src/alerts/match';
import { closedLines, closedRail, closures } from '../src/map/closures';
import { lineHops } from '../src/timetable/rail';

// wording modelled on real alerts; the places are made up
const alert = (title: string, extra: Partial<Alert> = {}): Alert => ({
  id: title, title, text: '', url: '', effect: 6, routes: [], stops: [], periods: [], ...extra,
});
const track = (lines: string, title = 'Weekend track closure') =>
  alert(title, { text: `Affected lines: ${lines}Next normal service: First train on Tuesday` });

describe('closed lines', () => {
  it('reads the affected lines, including other names for them', () => {
    expect(closedLines(track('T4 Cleveland'))).toEqual(['Cleveland']);
    expect(closedLines(track('T5 Varsity Lakes and T6 Beenleigh'))).toEqual(['Beenleigh', 'Gold Coast']);
    expect(closedLines(track('T2 Kippa Ring and T5 Brisbane Airport'))).toEqual(['Airport', 'Redcliffe Peninsula']);
  });

  it('paints nothing for "all lines" or for other alerts', () => {
    expect(closedLines(track('All lines', 'Late night track closures - inner city stations'))).toEqual([]);
    expect(closedLines(alert('Cleveland line delays'))).toEqual([]);
  });
});

describe('closed places', () => {
  const names = new Map([['st:eudlo', 'Eudlo'], ['st:palm', 'Palmwoods']]);

  it('shuts only the station named, and listed stops', () => {
    const shut = closures(
      [
        alert('Eudlo station - temporary closure', { stops: ['st:palm', 'st:eudlo'] }),
        alert('Smith Street - temporary stop closure', { stops: ['bus:1'] }),
        alert('Palmwoods station - lift outage', { stops: ['st:palm'] }),
      ],
      1000,
      names,
    );
    expect([...shut.places]).toEqual(['st:eudlo', 'bus:1']);
  });

  it('forgets a closure once it has finished, or before it starts', () => {
    const later = alert('Smith Street - temporary stop closure', { stops: ['bus:1'], periods: [[2000, 3000]] });
    expect(closures([later], 1000, names).places.size).toBe(0);
    expect(closures([later], 2500, names).places.size).toBe(1);
    expect(closures([later], 3001, names).places.size).toBe(0);
  });
});

describe('painting the rail map', () => {
  // a city station with two branches, both through routed
  const { hops, served } = lineHops(
    [
      { stations: ['c2', 'c1', 'city', 's1'], city: 2, before: 'Cleveland', after: 'Shorncliffe' },
      { stations: ['c2', 'city'], city: 1, before: 'Cleveland', after: 'Cleveland' }, // express
      { stations: ['f1', 'city'], city: 1, before: 'Ferny Grove', after: 'Ferny Grove' },
    ],
    () => [[0, 0], [1, 1]],
  );
  const rail = {
    hops, served,
    stations: ['c2', 'c1', 'city', 's1', 'f1'].map((id) => [id, 0, 0, 0, id]),
  } as unknown as RailMap;

  it('gives each stretch its line, leaving out express jumps', () => {
    expect(hops.map((h) => h[0])).toEqual([['Cleveland'], ['Cleveland'], ['Shorncliffe'], ['Ferny Grove']]);
    expect(served.city).toEqual(['Cleveland', 'Ferny Grove', 'Shorncliffe']);
  });

  it('counts an express against the track it passes over', () => {
    const { hops } = lineHops(
      [
        { stations: ['a', 'b', 'c'], city: -1, before: 'Beenleigh', after: 'Beenleigh' },
        { stations: ['a', 'c'], city: -1, before: 'Gold Coast', after: 'Gold Coast' },
      ],
      () => [[0, 0], [1, 1]],
    );
    expect(hops.map((h) => h[0])).toEqual([['Beenleigh', 'Gold Coast'], ['Beenleigh', 'Gold Coast']]);
  });

  it('paints only the part with no trains, or the whole line if the timetable has not changed', () => {
    const shut = { places: new Set<string>(), lines: new Set(['Cleveland']), routes: new Set<string>() };
    // a shuttle still runs on the outer stretch, c2 to c1
    const outer = hops.findIndex((h) => h[0].join() === 'Cleveland');
    const flags = hops.map((_, i) => (i === outer ? '1' : '0')).join('');
    const part = closedRail({ ...rail, days: { d: { hops: flags, stations: '10000' } } }, shut, 'd');
    expect(part.tracks).toHaveLength(1);
    expect(part.stations.map((s) => s[4])).toEqual(['c1']);
    const old = closedRail({ ...rail, days: { d: { hops: '1'.repeat(hops.length), stations: '11111' } } }, shut, 'd');
    expect(old.tracks).toHaveLength(2);
  });

  it('paints only the closed branch, keeping the shared city station open', () => {
    const red = closedRail(rail, { places: new Set(), lines: new Set(['Cleveland']), routes: new Set() }, '20261228');
    expect(red.tracks).toHaveLength(2);
    expect(red.stations.map((s) => s[4])).toEqual(['c2', 'c1']);
  });
});

describe('finished alerts', () => {
  it('are dropped, so no screen tries to show a date that does not exist', () => {
    const at = (title: string, periods: [number, number][]) => alert(title, { periods });
    const list = [at('over', [[100, 200]]), at('now', [[100, 900]]), at('later', [[800, 900]]), at('always', [])];
    const shown = sortAlerts(list, new Set(), 500);
    expect(shown.map((a) => a.title)).toEqual(['always', 'now', 'later']);
    expect(shown.every((a) => Number.isFinite(startsAt(a, 500)))).toBe(true);
  });
});
