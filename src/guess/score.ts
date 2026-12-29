/**
 * Works out which vehicle the phone is travelling on. Runs on the phone only,
 * and has no browser code so recordings can be replayed.
 */
import { tr } from '../i18n/index.ts';
export interface Sample {
  /** seconds since 1970 */
  t: number;
  lat: number;
  lon: number;
  /** metres */
  accuracy: number;
}

export interface Report {
  t: number;
  lat: number;
  lon: number;
}

export interface Candidate {
  /** trip ID */
  id: string;
  mode: 'train' | 'bus' | 'tram' | 'ferry';
  /** where the vehicle has reported being, oldest first */
  reports: Report[];
  /** [lon, lat] along the trip, empty when unknown */
  path: [number, number][];
  nextStop?: { lat: number; lon: number } | undefined;
}

export const WEIGHTS = { distance: 0.35, path: 0.25, direction: 0.2, speed: 0.1, stops: 0.1 };
export type Signals = Record<keyof typeof WEIGHTS, number>;

export interface Scored {
  candidate: Candidate;
  signals: Signals;
  total: number;
  /** metres between you and it, lined up in time */
  apart: number;
}

/** readings worse than this are ignored, unless there is nothing better */
const GOOD = 60;
const POOR = 160;
export const WALKING = 2.2; // metres a second, about 8 km/h
const STOPPED = 1.5;
const NEAR = 500;
/** an older report than this says nothing about now */
const STALE = 180;
/** how far ahead of an old report a vehicle is allowed to have got */
const OLDEST = 150;

const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const y = (a.lat - b.lat) * 111_000;
  const x = (a.lon - b.lon) * 111_000 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(x, y);
}

/** Drops wild readings, but keeps rough ones if the signal is poor throughout. */
export function usable(samples: Sample[]): Sample[] {
  const good = samples.filter((s) => s.accuracy <= GOOD);
  return good.length >= 4 ? good : samples.filter((s) => s.accuracy <= POOR);
}

/** Where the phone was at a moment within the recording. */
function phoneAt(samples: Sample[], t: number): { lat: number; lon: number } | null {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last || t < first.t - 8 || t > last.t + 8) return null;
  const i = samples.findIndex((s) => s.t >= t);
  if (i <= 0) return i === 0 ? first : last;
  const [a, b] = [samples[i - 1]!, samples[i]!];
  const share = (t - a.t) / (b.t - a.t || 1);
  return { lat: a.lat + (b.lat - a.lat) * share, lon: a.lon + (b.lon - a.lon) * share };
}

/** Metres a second, taken over spans long enough to smooth out GPS jitter. */
export function phoneSpeed(samples: Sample[]): number {
  const speeds: number[] = [];
  let from = samples[0];
  for (const s of samples) {
    if (from && s.t - from.t >= 10) {
      speeds.push(metres(from, s) / (s.t - from.t));
      from = s;
    }
  }
  speeds.sort((a, b) => a - b);
  return speeds[Math.floor(speeds.length / 2)] ?? 0;
}

function vehicleSpeed(reports: Report[]): number | null {
  const last = reports[reports.length - 1];
  const from = reports.find((r) => last && last.t - r.t <= 90 && last.t - r.t >= 8);
  return last && from ? metres(from, last) / (last.t - from.t) : null;
}

/** Worth scoring: recently seen, and close once its report's age is allowed for. */
export function isNear(candidate: Candidate, samples: Sample[], now: number): boolean {
  const here = samples[samples.length - 1];
  const report = candidate.reports[candidate.reports.length - 1];
  if (!here || !report || now - report.t > STALE) return false;
  const speed = vehicleSpeed(candidate.reports) ?? 20;
  return metres(here, report) <= NEAR + speed * Math.min(Math.max(0, now - report.t), OLDEST);
}

/** Distance from a point to the nearest part of a line. */
export function toPath(p: { lat: number; lon: number }, path: [number, number][]): number {
  const kx = 111_000 * Math.cos((p.lat * Math.PI) / 180);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const ax = (path[i - 1]![0] - p.lon) * kx;
    const ay = (path[i - 1]![1] - p.lat) * 111_000;
    const dx = (path[i]![0] - p.lon) * kx - ax;
    const dy = (path[i]![1] - p.lat) * 111_000 - ay;
    const share = clamp(-(ax * dx + ay * dy) / (dx * dx + dy * dy || 1));
    best = Math.min(best, Math.hypot(ax + dx * share, ay + dy * share));
  }
  return best;
}

function heading(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  return Math.atan2(b.lat - a.lat, (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180));
}

export function score(candidate: Candidate, samples: Sample[], now: number): Scored {
  const first = samples[0]!;
  const here = samples[samples.length - 1]!;
  const { reports, path } = candidate;
  const last = reports[reports.length - 1]!;
  const mySpeed = phoneSpeed(samples);
  const theirSpeed = vehicleSpeed(reports);

  // distance: compare each report with where you were at that same moment
  const lined = reports.flatMap((r) => {
    const me = phoneAt(samples, r.t);
    return me ? [{ r, me }] : [];
  });
  let apart: number;
  if (lined.length) {
    apart = lined.reduce((sum, l) => sum + metres(l.r, l.me), 0) / lined.length;
  } else {
    const age = Math.min(Math.max(0, now - last.t), OLDEST);
    apart = Math.max(0, metres(last, here) - (theirSpeed ?? mySpeed) * age) + 50;
  }
  // a train is long, and reports from one end of it
  const free = candidate.mode === 'train' ? 100 : 40;
  const distance = clamp(1 - (apart - free) / 360);

  const onPath =
    path.length > 1
      ? samples.filter((s) => toPath(s, path) <= Math.max(40, s.accuracy) + 20).length / samples.length
      : 0.5;

  let direction = 0.5;
  if (metres(first, here) > 60) {
    const moved = reports.find((r) => last.t - r.t <= 120 && metres(r, last) > 50);
    const towards = moved ? [moved, last] : candidate.nextStop && metres(last, candidate.nextStop) > 80 ? [last, candidate.nextStop] : null;
    if (towards) direction = clamp(Math.cos(heading(first, here) - heading(towards[0]!, towards[1]!)));
  }

  // speed and stopping: between one report and the next, did you do what it did?
  const alike: number[] = [];
  const agreed: number[] = [];
  for (let i = 1; i < lined.length; i++) {
    const [a, b] = [lined[i - 1]!, lined[i]!];
    const span = b.r.t - a.r.t;
    if (span < 5) continue;
    const theirs = metres(a.r, b.r) / span;
    const mine = metres(a.me, b.me) / span;
    alike.push(clamp(1 - Math.abs(theirs - mine) / Math.max(theirs, mine, 4)));
    agreed.push(theirs < STOPPED === mine < STOPPED ? 1 : 0);
  }
  const mean = (list: number[], otherwise: number) =>
    list.length ? list.reduce((a, b) => a + b, 0) / list.length : otherwise;
  const speed = mean(
    alike,
    theirSpeed === null ? 0.5 : clamp(1 - Math.abs(theirSpeed - mySpeed) / Math.max(theirSpeed, mySpeed, 4)),
  );

  const signals: Signals = { distance, path: onPath, direction, speed, stops: mean(agreed, 0.5) };
  const total = (Object.keys(WEIGHTS) as (keyof Signals)[]).reduce((sum, k) => sum + WEIGHTS[k] * signals[k], 0);
  return { candidate, signals, total, apart: Math.round(apart) };
}

export type Verdict = 'strong' | 'close' | 'weak';

export function rank(candidates: Candidate[], samples: Sample[], now: number): { verdict: Verdict; ranked: Scored[] } {
  const ranked = candidates
    .filter((c) => isNear(c, samples, now))
    .map((c) => score(c, samples, now))
    .sort((a, b) => b.total - a.total);
  const [best, next] = ranked;
  // standing still, everything at the platform looks alike
  const moving = phoneSpeed(samples) > WALKING;
  const verdict: Verdict =
    best && moving && best.total >= 0.7 && (!next || best.total - next.total >= 0.12)
      ? 'strong'
      : best && best.total >= 0.45
        ? 'close'
        : 'weak';
  return { verdict, ranked };
}

/** A plain sentence on why this one came first. */
export function reason(s: Scored): string {
  const parts = [
    s.apart < 150 ? tr("it has been right where you were") : tr("it was about {0} m from you", s.apart),
    s.signals.path > 0.8 ? tr("you stayed on its route") : null,
    s.signals.direction > 0.8 ? tr("you are heading the same way") : null,
  ].filter(Boolean);
  return `${parts.join(', ')}.`.replace(/^./, (c) => c.toUpperCase());
}
