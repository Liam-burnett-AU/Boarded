/** Loads one day's trips, adds the long distance trains, and finds places by name. */
import { dayOffsets } from '../long/days';
import places from '../long/places.json';
import timetables from '../long/timetables.json';
import { load } from '../map/data';
import type { PlanDay, PlanStops } from '../timetable/planfile';
import { parseGtfsTime } from '../timetable/time';
import { buildNetwork } from './network';
import type { Network, Place } from './raptor';

export const LONG_DISTANCE = 100;
/** long distance trains are only suggested for trips at least this long */
const MINIMUM = 150_000;

const positions = places as unknown as Record<string, [number, number]>;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Adds the long distance trains that leave on this date. */
export function addLongDistance(network: Network, date: string): void {
  const day = WEEKDAYS[new Date(Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6))).getUTCDay()]!;
  const at = new Map<string, number>();
  const stop = (station: string) => {
    let i = at.get(station);
    if (i === undefined) {
      const [lon, lat] = positions[station]!;
      const name = `${station.replace(/ \(.*\)$/, '')} (long distance)`;
      at.set(station, (i = network.stops.push({ id: `long:${station}`, name, lat, lon }) - 1));
    }
    return i;
  };
  for (const service of timetables.services) {
    for (const leg of service.legs) {
      for (const run of leg.runs) {
        if (run.days !== 'Daily' && !run.days.split(', ').includes(day)) continue;
        const offsets = dayOffsets(run.stops);
        // stops made only when booked are left out: you cannot simply turn up
        const calls = run.stops
          .map(([name, arrive, depart, booked], i) => ({
            name: String(name),
            time: parseGtfsTime(`${depart || arrive}:00`) + offsets[i]! * 86400,
            booked,
          }))
          .filter((c) => !c.booked);
        const start = calls[0]!.time;
        network.patterns.push({
          routeId: service.id,
          number: service.name,
          type: LONG_DISTANCE,
          minimum: MINIMUM,
          stops: calls.map((c) => stop(c.name)),
          trips: [{ id: `${service.id}:${run.train}`, start, offsets: calls.map((c) => c.time - start) }],
        });
      }
    }
  }
}

export async function loadNetwork(date: string): Promise<Network> {
  const [stops, day] = await Promise.all([
    load<PlanStops>('plan/stops.json'),
    load<PlanDay>(`plan/${date}.json`),
  ]);
  const network = buildNetwork(stops, day);
  addLongDistance(network, day.date);
  return network;
}

/** A station's platforms count as one place. */
export const baseName = (name: string) => name.replace(/,? platform \w+$/i, '');

export async function placeNames(): Promise<Place[]> {
  const stops = await load<PlanStops>('plan/stops.json');
  const groups = new Map<string, { lat: number; lon: number; count: number }>();
  for (const [, full, lat, lon] of stops) {
    const name = baseName(full);
    const g = groups.get(name);
    if (g) {
      g.lat += lat;
      g.lon += lon;
      g.count++;
    } else groups.set(name, { lat, lon, count: 1 });
  }
  return [...groups].map(([name, g]) => ({ name, lat: g.lat / g.count, lon: g.lon / g.count }));
}

/** Names holding every word typed, stations first. */
export function findPlaces(all: Place[], text: string, limit = 12): Place[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const rank = (name: string) =>
    (name.startsWith(words[0]!) ? 0 : 2) + (/ station\b/.test(name) ? 0 : 1);
  return all
    .map((place) => ({ place, name: place.name.toLowerCase() }))
    .filter((p) => words.every((w) => p.name.includes(w)))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.name.length - b.name.length)
    .slice(0, limit)
    .map((p) => p.place);
}
