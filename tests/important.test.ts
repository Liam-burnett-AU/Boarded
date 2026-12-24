import { describe, expect, it } from 'vitest';
import type { Alert } from '../src/live/types';
import { importantFor } from '../src/plan/important';
import type { Journey, Leg } from '../src/plan/raptor';
import { journeyName, keep, withRoutes } from '../src/plan/saved';

const stop = (id: string) => ({ id: `seq:${id}`, name: id, lat: -27, lon: 153, time: 0 });
const ride = (routeId: string, type: number, from: string, to: string) =>
  ({ kind: 'ride', routeId, type, stops: [stop(from), stop(to)] }) as unknown as Leg;
// a bus then a train, 08:00 to 09:00
const journey: Journey = {
  start: 8 * 3600,
  end: 9 * 3600,
  legs: [ride('seq:333-5', 3, 'home', 'roma'), ride('seq:BRBN-5', 2, 'p4', 'boggo')],
};
const midnight = 1_000_000;

const alert = (title: string, extra: Partial<Alert> = {}): Alert => ({
  id: title, title, text: '', url: '', effect: 8, routes: [], stops: [], periods: [], ...extra,
});
const shown = (alerts: Alert[]) =>
  importantFor(alerts, journey, midnight, (id) => (id === 'seq:p4' ? 'seq:place_roma' : undefined)).map((a) => a.title);

describe('important alerts for a journey', () => {
  it('shows closures and replacements on your services, even after a timetable change', () => {
    expect(shown([
      alert('Track closure: buses replace trains', { routes: ['seq:BRBN-6'] }),
      alert('Bus changes', { effect: 4, routes: ['seq:333-5'] }),
      alert('Cleveland line track closure', { routes: ['seq:BRCL-5'] }),
    ])).toEqual(['Track closure: buses replace trains', 'Bus changes']);
  });

  it('shows a closed stop only if you use it, including by its station', () => {
    expect(shown([
      alert('Roma Street station closure', { stops: ['seq:place_roma'], routes: ['seq:BRBN-5'] }),
      alert('Moorooka station - extended closure', { stops: ['seq:place_moo'], routes: ['seq:BRBN-5'] }),
      alert('Smith Street - temporary stop closure', { stops: ['seq:home'] }),
    ])).toEqual(['Roma Street station closure', 'Smith Street - temporary stop closure']);
  });

  it('leaves out late running notices, minor changes and other times', () => {
    expect(shown([
      alert('8:36am route 333 delayed up to 16 minutes', { effect: 4, routes: ['seq:333-5'] }),
      alert('New timetable', { effect: 6, routes: ['seq:333-5'] }),
      alert('Track closure next week', { routes: ['seq:BRBN-5'], periods: [[midnight + 7 * 86400, 0]] }),
      alert('Track closure last night', { routes: ['seq:BRBN-5'], periods: [[0, midnight + 3600]] }),
    ])).toEqual([]);
  });
});

describe('saved journeys', () => {
  it('keeps "my location" as wherever you are at the time', () => {
    const to = { name: 'Boggo Road station', lat: -27.5, lon: 153 };
    const saved = keep({ name: 'My location', lat: -27, lon: 153 }, to);
    expect(saved.from).toBeNull();
    expect(journeyName(saved)).toBe('My location to Boggo Road station');
  });

  it('keeps the rides chosen and adds their routes to My routes once', () => {
    const to = { name: 'Boggo Road station', lat: -27.5, lon: 153 };
    const saved = keep({ name: 'Home', lat: -27, lon: 153 }, to, journey, () => 'seq:station');
    expect(saved.legs?.map((l) => [l.from.id, l.from.station])).toEqual([['seq:home', 'seq:station'], ['seq:p4', 'seq:station']]);
    expect(withRoutes(['333'], saved)).toEqual(['333', 'Beenleigh']);
  });
});
