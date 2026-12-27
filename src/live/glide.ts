/** How vehicles move between reports. No browser code here. */
import { between, type Point } from './motion.ts';

/** shortest and longest a slide may take */
const QUICKEST = 10_000;
const SLOWEST = 45_000;

export interface Glide {
  from: Point;
  to: Point;
  /** milliseconds, on the same clock as `now` */
  started: number;
  length: number;
  /** when the vehicle reported this, in seconds */
  report: number;
}

export const glidePosition = (g: Glide, now: number): Point => between(g.from, g.to, (now - g.started) / g.length);

/**
 * Carries on smoothly towards a newer report, taking as long as the vehicle did
 * between reports. An older report, from a slower cache, never pulls it back.
 */
export function glide(old: Glide | undefined, to: Point, report: number, now: number): Glide {
  if (!old) return { from: to, to, started: now, length: QUICKEST, report };
  if (report <= old.report) return old;
  const length = Math.min(SLOWEST, Math.max(QUICKEST, (report - old.report) * 1000));
  return { from: glidePosition(old, now), to, started: now, length, report };
}
