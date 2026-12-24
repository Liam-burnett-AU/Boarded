/** Saved stops and the trip you make most, both kept on this phone. */
import type { Trip } from '../trips/model.ts';

const KEY = 'boarded:stops';

export function savedStops(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export const storeStops = (list: string[]) => localStorage.setItem(KEY, JSON.stringify(list));

export interface Usual {
  route: string;
  fromId: string;
  fromName: string;
  toId: string;
}

/** A route caught from the same place at least twice. */
export function usualTrip(trips: Trip[]): Usual | undefined {
  const seen = new Map<string, { count: number; usual: Usual }>();
  for (const t of trips) {
    if (!t.alight || !t.board.stopId || !t.alight.stopId) continue;
    const key = `${t.routeName}|${t.board.stopName}|${t.alight.stopName}`;
    const entry = seen.get(key) ?? {
      count: 0,
      usual: { route: t.routeName, fromId: t.board.stopId, fromName: t.board.stopName, toId: t.alight.stopId },
    };
    entry.count++;
    seen.set(key, entry);
  }
  return [...seen.values()].filter((e) => e.count >= 2).sort((a, b) => b.count - a.count)[0]?.usual;
}
