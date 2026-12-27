/** Journeys kept for later, on this phone. */
import { routeLabels, tidy } from '../alerts/match.ts';
import { lineName } from '../live/lines.ts';
import type { Journey, Place } from './raptor.ts';

export interface SavedLeg {
  routeId: string;
  /** GTFS route type, or 100 for long distance */
  type: number;
  /** what the route is called: "333", "Cleveland line" */
  name: string;
  /** where you get on and off, each with its station when it has one */
  from: { id: string; name: string; station: string; lat: number; lon: number };
  to: { id: string; name: string; station: string; lat: number; lon: number };
  /** seconds after midnight, as planned */
  start: number;
  end: number;
}

export interface SavedJourney {
  /** null means wherever you are at the time */
  from: Place | null;
  to: Place;
  /** the way that was chosen when it was saved */
  legs?: SavedLeg[];
  /** one you make regularly: it stays after being taken */
  commute?: boolean;
  /** the last day it was added to history, as YYYYMMDD */
  takenOn?: string;
}

const KEY = 'boarded:journeys';
const FOLLOWED = 'boarded:routes';
/** the journey the planner should run as soon as it opens */
export const RUN = 'boarded:run';

export function savedJourneys(): SavedJourney[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedJourney[];
    return list.filter((j) => Number.isFinite(j?.to?.lat));
  } catch {
    return [];
  }
}

/** "My location" is saved as wherever you happen to be, not where you were today. */
export function keep(
  from: Place,
  to: Place,
  journey?: Journey,
  stationOf: (stopId: string) => string | undefined = () => undefined,
): SavedJourney {
  const end = (s: { id: string; name: string; lat: number; lon: number }) => ({
    id: s.id, name: s.name, station: stationOf(s.id) ?? s.id, lat: s.lat, lon: s.lon,
  });
  const legs = journey?.legs.flatMap((l): SavedLeg[] =>
    l.kind === 'ride'
      ? [{
          routeId: l.routeId,
          type: l.type,
          name: l.type === 2 ? lineName(l.routeId) : l.number,
          from: end(l.stops[0]!),
          to: end(l.stops[l.stops.length - 1]!),
          start: l.start,
          end: l.end,
        }]
      : [],
  );
  return { from: from.name === 'My location' ? null : from, to, ...(legs && { legs }) };
}

export const journeyName = (j: SavedJourney) => `${j.from?.name ?? 'My location'} to ${j.to.name}`;

export function storeJourneys(list: SavedJourney[]): void {
  localStorage.setItem(KEY, JSON.stringify(list));
}

/** Adds the journey's routes to "My routes" on the Alerts page. */
export function withRoutes(followed: string[], j: SavedJourney): string[] {
  const have = new Set(followed.map(tidy));
  const more = (j.legs ?? [])
    .filter((l) => l.type !== 100)
    .flatMap((l) => routeLabels(l.routeId))
    .filter((label) => !have.has(tidy(label)));
  return [...followed, ...new Set(more)];
}

export function followRoutes(j: SavedJourney): void {
  let followed: string[] = [];
  try {
    followed = JSON.parse(localStorage.getItem(FOLLOWED) ?? '[]') as string[];
  } catch {
    // a damaged list is replaced
  }
  localStorage.setItem(FOLLOWED, JSON.stringify(withRoutes(followed, j)));
}

/** Once taken, a one off plan is finished with; a commute stays, marked for today. */
export function afterTaken(list: SavedJourney[], name: string, today: string): SavedJourney[] {
  return list.flatMap((j) =>
    journeyName(j) !== name ? [j] : j.commute ? [{ ...j, takenOn: today }] : [],
  );
}

export const toggleCommute = (list: SavedJourney[], name: string) =>
  list.map((j) => (journeyName(j) === name ? { ...j, commute: !j.commute } : j));
