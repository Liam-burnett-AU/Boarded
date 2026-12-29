/** Ends a trip for you when your stop is reached, and tells you before it. */
import { tr } from '../i18n/index.ts';
import type { VehiclesResponse } from '../live/types';
import { arrived, getOffIndex, type Trip } from './model';
import { notify } from './notify';
import { activeTrip, tripStore } from './store';

const ZONE = 'Australia/Brisbane';
export const AUTO_ENDED = 'boarded:auto-ended';
/** tell the person this long before their stop */
const WARN = 2 * 60_000;

async function live(trip: Trip) {
  if (trip.mode === 'long' || !trip.gtfsTripId) return undefined;
  try {
    // every vehicle of this type is asked for, so the server cannot tell which one you are on
    const response = await fetch(`./api/seq/vehicles?mode=${trip.mode}`);
    if (!response.ok) return undefined;
    const data: VehiclesResponse = await response.json();
    return data.vehicles.find((v) => v.tripId === trip.gtfsTripId);
  } catch {
    return undefined;
  }
}

/** One check. Runs when the app opens, comes back to the front, and while it is open. */
export async function checkTrip(): Promise<void> {
  const trip = await activeTrip();
  if (!trip?.calls?.length) return;
  const vehicle = await live(trip);
  const delay = vehicle?.next?.delay ?? trip.delaySeconds;
  const stop = trip.calls[getOffIndex(trip)]!;
  const due = Date.parse(stop.time) + delay * 1000;
  const now = Date.now();
  if (now >= due - WARN && now < due + WARN) {
    void notify(tr("Your stop is next"), tr("Get ready to get off at {0}.", stop.stopName), `soon:${trip.id}`);
  }
  const done = arrived(trip, now, delay, vehicle?.stopId, ZONE);
  if (!done) return;
  // the trip may have been ended by hand while the live position was fetched
  if ((await activeTrip())?.id !== trip.id) return;
  await tripStore.save(done);
  localStorage.setItem(AUTO_ENDED, JSON.stringify(trip));
  void notify(tr("Trip saved"), tr("You reached {0}.", stop.stopName), `done:${trip.id}`);
  window.dispatchEvent(new Event(AUTO_ENDED));
}

export function watchTrips(): () => void {
  const check = () => !document.hidden && checkTrip().catch((e: unknown) => console.warn(e));
  check();
  document.addEventListener('visibilitychange', check);
  const timer = window.setInterval(check, 30_000);
  return () => {
    document.removeEventListener('visibilitychange', check);
    window.clearInterval(timer);
  };
}
