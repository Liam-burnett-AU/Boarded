/** Journeys kept for later: just the two ends, on this phone. */
import type { Place } from './raptor';

export interface SavedJourney {
  /** null means wherever you are at the time */
  from: Place | null;
  to: Place;
}

const KEY = 'boarded:journeys';

export function savedJourneys(): SavedJourney[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedJourney[];
    return list.filter((j) => Number.isFinite(j?.to?.lat));
  } catch {
    return [];
  }
}

/** "My location" is saved as wherever you happen to be, not where you were today. */
export const keep = (from: Place, to: Place): SavedJourney => ({
  from: from.name === 'My location' ? null : from,
  to,
});

export const journeyName = (j: SavedJourney) => `${j.from?.name ?? 'My location'} to ${j.to.name}`;

export function storeJourneys(list: SavedJourney[]): void {
  localStorage.setItem(KEY, JSON.stringify(list));
}
