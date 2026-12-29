/** Turning a show into a planned trip. No browser code here. */
import { addDays } from '../timetable/time.ts';

export const EVE = '20261231';
/** get there this long before the fireworks */
const EARLY = 45;
export const GO = 'boarded:go';

export interface Go {
  name: string;
  lat: number;
  lon: number;
  /** "2026-12-31T19:00", when to be there */
  by: string;
}

export function arriveBy(time: string): string {
  const [h, m] = time.split(':').map(Number) as [number, number];
  // midnight is the end of New Year's Eve
  const total = (h < 12 ? h + 24 : h) * 60 + m - EARLY;
  const date = total >= 1440 ? addDays(EVE, 1) : EVE;
  const clock = (n: number) => String(n).padStart(2, '0');
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}T${clock(Math.floor(total / 60) % 24)}:${clock(total % 60)}`;
}

export function showTime(time: string): string {
  if (time === '00:00') return 'Midnight';
  const [h, m] = time.split(':').map(Number) as [number, number];
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}pm`;
}
