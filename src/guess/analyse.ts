/** Turns what was collected into ranked services, with their routes and stops. */
import type { RouteMapFile } from '../live/types';
import { load, loadReach, loadRoute } from '../map/data';
import { scheduledStops, type StopNames, type TripStop } from '../map/journeys';
import { joinHops } from '../plan/path';
import type { PlanStops } from '../timetable/planfile';
import { fileName } from '../timetable/format';
import type { Collected, Seen } from './session';
import { isNear, metres, rank, usable, type Candidate, type Scored, type Verdict } from './score';

export interface Found extends Scored {
  seen: Seen;
  headsign: string;
  number: string;
  stops: (TripStop & { lat: number; lon: number })[];
  /** index of the stop it is heading to, or -1 */
  next: number;
}

export interface Analysis {
  verdict: Verdict;
  found: Found[];
  /** everything scored, kept for a test recording */
  candidates: Candidate[];
}

export async function analyse({ samples, vehicles }: Collected, now: number): Promise<Analysis> {
  const good = usable(samples);
  const rough: Candidate[] = [...vehicles].map(([id, v]) => ({ id, mode: v.mode, reports: v.reports, path: [] }));
  const near = good.length ? rough.filter((c) => isNear(c, good, now)) : [];
  if (!near.length) return { verdict: 'weak', found: [], candidates: [] };

  const [planStops, reach] = await Promise.all([load<PlanStops>('plan/stops.json'), loadReach()]);
  const places = new Map(planStops.map(([id, name, lat, lon]) => [id, { name, lat, lon }]));
  const details = new Map<string, Omit<Found, keyof Scored>>();

  await Promise.all(
    near.map(async (c) => {
      const seen = vehicles.get(c.id)!;
      try {
        const routeId = seen.latest.routeId;
        const file = await loadRoute(routeId);
        const map = c.mode === 'train' ? undefined : await load<RouteMapFile>(`routemap/${fileName(routeId)}.json`);
        const names: StopNames = map
          ? Object.fromEntries(Object.entries(map.stops).map(([id, [name, , , platform]]) => [id, [id, name, platform]]))
          : reach.stops;
        c.path = [];
        const stops = (scheduledStops(file, c.id, names) ?? []).map((s) => ({
          ...s,
          lat: places.get(s.id)?.lat ?? 0,
          lon: places.get(s.id)?.lon ?? 0,
        }));
        const station = (id: string) => reach.stops[id]?.[0] ?? id;
        c.path = joinHops(stops, (a, b) => (map ? map.hops[`${a}>${b}`] : reach.hops[`${station(a)}>${station(b)}`]));
        const next = stops.findIndex((s) => s.id === seen.latest.stopId);
        c.nextStop = stops[next] ?? places.get(seen.latest.stopId);
        details.set(c.id, {
          seen,
          stops,
          next,
          headsign: file.trips.find((t) => t[0] === c.id)?.[4] ?? '',
          number: file.shortName,
        });
      } catch {
        // without its route it can still be judged on position
        details.set(c.id, { seen, stops: [], next: -1, headsign: '', number: '' });
      }
    }),
  );

  const { verdict, ranked } = rank(near, good, now);
  return {
    verdict,
    found: ranked.slice(0, 4).map((s) => ({ ...s, ...details.get(s.candidate.id)! })),
    candidates: near,
  };
}

/** The stop nearest where the recording began, at or before the one ahead. */
export function boardedAt(found: Found, start: { lat: number; lon: number }): number {
  const limit = found.next > 0 ? found.next : found.stops.length - 1;
  let best = 0;
  for (let i = 1; i < limit; i++) {
    if (metres(found.stops[i]!, start) < metres(found.stops[best]!, start)) best = i;
  }
  return best;
}
