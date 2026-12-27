/** Shapes of the small files the splitter writes. Every ID starts with its region. */
import type { Service } from './time.ts';

export const BLOCK_SECONDS = 3 * 3600;

export interface Manifest {
  region: string;
  timeZone: string;
  builtAt: string;
  feedVersion: string;
}

export type Services = Record<string, Service>;

export interface SearchIndex {
  /** id, name, lat, lon, parent station id, platform, is a station */
  stops: [string, string, number, number, string, string, 0 | 1][];
  /** id, short name, long name, GTFS route type */
  routes: [string, string, string, number][];
}

export interface Pattern {
  stops: string[];
  shape: string;
}

export interface Profile {
  pattern: number;
  /** seconds after the trip starts, one for each stop in the pattern */
  departures: number[];
  /** only present when an arrival differs from its departure */
  arrivals?: number[];
}

export interface RouteFile {
  id: string;
  shortName: string;
  longName: string;
  type: number;
  patterns: Pattern[];
  profiles: Profile[];
  /** trip id, service id, profile index, start time, headsign */
  trips: [string, string, number, number, string][];
}

export type ShapeFile = Record<string, [number, number][]>;

/** time, route index, service index, headsign index, trip id */
export type Departure = [number, number, number, number, string];

export interface DepartureList {
  routes: string[];
  services: string[];
  headsigns: string[];
  departures: Departure[];
}

export interface StopFile extends Partial<DepartureList> {
  id: string;
  name: string;
  platform: string;
  /** stations only: the platforms underneath */
  children?: string[];
  /** busy stops only: departures are in stops/<id>/<block>.json */
  blocks?: number[];
}

/** File name for a raw or prefixed ID, safe to serve as part of a URL. */
export function fileName(id: string): string {
  const raw = id.slice(id.indexOf(':') + 1);
  return raw.replace(/[^A-Za-z0-9_-]/g, (c) => `~${c.charCodeAt(0).toString(16)}`);
}

/**
 * Regional stops are filed a hundred to a file, keyed by fileName, to stay
 * within the host's limit on files. TransLink numbers them from 700000.
 */
export function stopGroup(id: string): string | null {
  return /^[a-z]+:([789]\d{3})\d{2}$/.exec(id)?.[1] ?? null;
}
