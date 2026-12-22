/** Small timetable files, downloaded when first needed and then reused. */
import type { Reach, TripResponse, UpdatesResponse } from '../live/types';
import { fileName, type RouteFile } from '../timetable/format';

const files = new Map<string, Promise<unknown>>();

export function load<T>(path: string): Promise<T> {
  let file = files.get(path);
  if (!file) {
    file = fetch(`./data/seq/${path}`).then((r) => {
      if (!r.ok) throw new Error(`${path} ${r.status}`);
      return r.json();
    });
    // a failed download must be tried again next time
    file.catch(() => files.delete(path));
    files.set(path, file);
  }
  return file as Promise<T>;
}

export const loadRoute = (id: string) => load<RouteFile>(`routes/${fileName(id)}.json`);
export const loadReach = () => load<Reach>('reach.json');

export async function loadLiveTrip(tripId: string, signal: AbortSignal): Promise<TripResponse> {
  const response = await fetch(`./api/seq/trips/${encodeURIComponent(tripId)}`, { signal });
  if (!response.ok) throw new Error(`Live times ${response.status}`);
  return response.json();
}

export async function loadUpdates(tripIds: string[]): Promise<UpdatesResponse> {
  const query = new URLSearchParams(tripIds.map((id) => ['trip', id]));
  const response = await fetch(`./api/seq/updates?${query}`);
  if (!response.ok) throw new Error(`Live times ${response.status}`);
  return response.json();
}
