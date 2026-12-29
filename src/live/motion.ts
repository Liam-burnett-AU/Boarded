import { tr } from '../i18n/index.ts';
export const FADE_AFTER = 120;
export const HIDE_AFTER = 600;

export function opacityForAge(seconds: number): number {
  if (seconds > HIDE_AFTER) return 0;
  return seconds > FADE_AFTER ? 0.45 : 1;
}

export type Point = [lon: number, lat: number];

/** Slides towards the newest report and stops there: never guesses beyond it. */
export function between(from: Point, to: Point, progress: number): Point {
  // a jump of several kilometres is a correction, not movement
  if (Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]) > 0.08) return to;
  const t = Math.min(1, Math.max(0, progress));
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}

export function delayText(delay: number | null): string {
  if (delay === null) return tr("No delay information");
  const minutes = Math.round(Math.abs(delay) / 60);
  if (minutes < 1) return tr("On time");
  return tr(delay > 0 ? '{0} min late' : '{0} min early', minutes);
}
