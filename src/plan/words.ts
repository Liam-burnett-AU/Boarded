import { tr } from '../i18n/index.ts';
import { lineName } from '../live/lines';
import { LONG_DISTANCE } from './data';
import type { Leg } from './raptor';

type Ride = Extract<Leg, { kind: 'ride' }>;

export const MODE_OF: Record<number, 'train' | 'bus' | 'ferry' | 'tram'> = { 0: 'tram', 2: 'train', 3: 'bus', 4: 'ferry' };
export const COLOUR_OF: Record<number, string> = { 0: '#e8a317', 2: '#c45ab8', 3: '#3f7fe0', 4: '#1f9d8f', [LONG_DISTANCE]: '#f37021' };

export function rideName(ride: Ride): string {
  if (ride.type === LONG_DISTANCE) return ride.number;
  if (ride.type === 2) {
    const line = lineName(ride.routeId);
    return line === 'Train' ? tr(line) : tr('{0} train', line.replace(/ line$/, ''));
  }
  const mode = MODE_OF[ride.type] ?? 'bus';
  return `${tr(`${mode[0]!.toUpperCase()}${mode.slice(1)}`)} ${ride.number}`;
}

/** The short form for the list of choices. */
export const rideTag = (ride: Ride) =>
  ride.type === 2 ? tr('Train') : ride.type === LONG_DISTANCE ? ride.number : ride.number;

export const minutes = (seconds: number) => tr('{0} min', Math.max(1, Math.round(seconds / 60)));
