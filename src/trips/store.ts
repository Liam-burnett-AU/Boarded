/** Where trips are kept. One interface, so a native app could swap it later. */
import type { Trip } from './model';

export interface TripStore {
  all(): Promise<Trip[]>;
  save(trip: Trip): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function indexedDbStore(name = 'boarded'): TripStore {
  let opening: Promise<IDBDatabase> | undefined;
  const open = () =>
    (opening ??= new Promise((resolve, reject) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('trips', { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => {
        opening = undefined;
        reject(r.error);
      };
    }));

  /** Resolves once the change is safely written, not merely asked for. */
  async function change(work: (s: IDBObjectStore) => void): Promise<void> {
    const tx = (await open()).transaction('trips', 'readwrite');
    work(tx.objectStore('trips'));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }

  return {
    all: async () => request((await open()).transaction('trips').objectStore('trips').getAll() as IDBRequest<Trip[]>),
    save: (trip) => change((s) => s.put(trip)),
    remove: (id) => change((s) => s.delete(id)),
    clear: () => change((s) => s.clear()),
  };
}

export const tripStore = indexedDbStore();

/** Adds only the trips not already saved, and says how many. */
export async function restore(store: TripStore, trips: Trip[]): Promise<number> {
  const have = new Set((await store.all()).map((t) => t.id));
  let added = 0;
  for (const trip of trips) {
    if (have.has(trip.id)) continue;
    have.add(trip.id);
    await store.save(trip);
    added++;
  }
  return added;
}

export const activeTrip = async (store: TripStore = tripStore) => (await store.all()).find((t) => !t.alight);
