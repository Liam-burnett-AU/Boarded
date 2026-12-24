/** Every service that goes from your stop to where you get off, not just the planned one. */
import { baseName } from './data';
import type { Leg, Network } from './raptor';

type Ride = Extract<Leg, { kind: 'ride' }>;

export interface Option {
  type: number;
  number: string;
  /** when it is due at your stop, seconds after midnight */
  time: number;
  /** where your stop is along its trip */
  boardAt: number;
  calls: string[];
}

/** how long before and after your ride other services are of interest */
const EARLIER = 30 * 60;
const LATER = 90 * 60;

export function optionsFor(network: Network, ride: Ride): Map<string, Option> {
  const { stops } = network;
  const from = baseName(ride.stops[0]!.name);
  const to = baseName(ride.stops.at(-1)!.name);
  const found = new Map<string, Option>();
  for (const pattern of network.patterns) {
    if (pattern.type !== ride.type) continue;
    const board = pattern.stops.findIndex((s) => baseName(stops[s]!.name) === from);
    if (board < 0 || !pattern.stops.slice(board + 1).some((s) => baseName(stops[s]!.name) === to)) continue;
    const calls = pattern.stops.map((s) => stops[s]!.id);
    for (const trip of pattern.trips) {
      const time = trip.start + trip.offsets[board]!;
      if (time >= ride.start - EARLIER && time <= ride.start + LATER) {
        found.set(trip.id, { type: pattern.type, number: pattern.number, time, boardAt: board, calls });
      }
    }
  }
  return found;
}
