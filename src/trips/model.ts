/** A saved trip, and what can be worked out from a list of them. No browser code here. */
export const SCHEMA_VERSION = 1;

export interface End {
  stopId: string;
  stopName: string;
  platform: string;
  /** local time with its offset, such as 2026-12-22T09:32:00+10:00 */
  time: string;
  lat: number;
  lon: number;
}

/** A stop still to come, kept only while the trip is under way. */
export interface Call {
  stopId: string;
  stopName: string;
  platform: string;
  time: string;
  lat: number;
  lon: number;
}

export type TripMode = 'train' | 'bus' | 'tram' | 'ferry' | 'long';
export const MODES: TripMode[] = ['train', 'bus', 'tram', 'ferry', 'long'];
export const MODE_NAMES: Record<TripMode, string> = {
  train: 'Train', bus: 'Bus', tram: 'Tram', ferry: 'Ferry', long: 'Long distance',
};

export interface Trip {
  schemaVersion: number;
  id: string;
  mode: TripMode;
  routeName: string;
  vehicleLabel: string;
  gtfsTripId: string;
  serviceDate: string;
  board: End;
  /** null while still on board */
  alight: End | null;
  delaySeconds: number;
  distanceMetres: number;
  matchConfidence: number | null;
  confirmedByUser: boolean;
  calls?: Call[];
  /** our route ID, for drawing where you went */
  routeId?: string;
  /** the stops passed, as [lon, lat], kept once the trip is finished */
  path?: [number, number][];
  // the rest are kept only while the trip is under way
  /** every stop of the service, for the map */
  line?: Call[];
  /** which of `calls` you are getting off at */
  gettingOff?: number;
  /** you said you were still on board, so it is not ended for you */
  stayOn?: boolean;
}

/** An ISO time in the region's own time zone, never assuming Brisbane. */
export function localIso(epochMs: number, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-AU', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(epochMs).map((p) => [p.type, p.value]),
  );
  const wall = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
  const offset = Math.round((Date.parse(`${wall}Z`) - epochMs) / 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const size = Math.abs(offset);
  return `${wall}${offset < 0 ? '-' : '+'}${pad(Math.floor(size / 60))}:${pad(size % 60)}`;
}

function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  if (!a.lat || !b.lat) return 0; // a place typed in by hand has no position
  const y = (a.lat - b.lat) * 111_000;
  const x = (a.lon - b.lon) * 111_000 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(x, y);
}

/** Straight lines from stop to stop: close enough for a total. */
export const distanceAlong = (stops: { lat: number; lon: number }[]) =>
  Math.round(stops.slice(1).reduce((sum, stop, i) => sum + metres(stops[i]!, stop), 0));

/**
 * When the trip ended: now, or the typed clock time. Only a time far earlier
 * than boarding means midnight has passed; a little earlier is an early service.
 */
export function endTime(board: string, typed: string, now: number, timeZone: string): string {
  const start = Date.parse(board);
  let end = typed ? Date.parse(`${board.slice(0, 10)}T${typed}:00${board.slice(19)}`) : now;
  if (start - end > 12 * 3600_000) end += 86_400_000;
  return localIso(Math.max(start, end), timeZone);
}

/** You are already aboard, so you cannot have got on later than now. */
export const boardTime = (timetabled: number, delaySeconds: number, now: number, timeZone: string) =>
  localIso(Math.min(timetabled + delaySeconds * 1000, now), timeZone);

export function finishTrip(trip: Trip, alightAt: number, time: string): Trip {
  const calls = trip.calls ?? [];
  const call = calls[alightAt];
  if (!call) throw new Error('No such stop');
  const { calls: _calls, line: _line, gettingOff: _off, stayOn: _stay, ...rest } = trip;
  const passed = [trip.board, ...calls.slice(0, alightAt + 1)];
  return {
    ...rest,
    alight: { ...call, time },
    distanceMetres: distanceAlong(passed),
    path: passed.filter((s) => s.lat).map((s): [number, number] => [s.lon, s.lat]),
  };
}

/** How long after the due time a trip is taken to be over. */
const ARRIVED_AFTER = 3 * 60_000;

/** The stop you are getting off at. */
export const getOffIndex = (t: Trip) =>
  Math.max(0, Math.min((t.calls?.length ?? 1) - 1, t.gettingOff ?? Number.MAX_SAFE_INTEGER));

/**
 * The finished trip once your stop is reached, or null while still on the way.
 * headingTo is where the live vehicle says it is, when there is one.
 */
export function arrived(trip: Trip, now: number, delaySeconds: number, headingTo: string | undefined, timeZone: string): Trip | null {
  if (trip.alight || trip.stayOn || !trip.calls?.length) return null;
  const off = getOffIndex(trip);
  const due = Date.parse(trip.calls[off]!.time) + delaySeconds * 1000;
  if (now < due + ARRIVED_AFTER) return null;
  // a vehicle still short of your stop proves you are not there, however late
  const at = trip.calls.findIndex((c) => c.stopId === headingTo);
  if (at >= 0 && at <= off && now < due + 3600_000) return null;
  return finishTrip(trip, off, localIso(Math.max(Date.parse(trip.board.time), due), timeZone));
}

export const tripSeconds = (t: Trip) =>
  t.alight ? Math.max(0, (Date.parse(t.alight.time) - Date.parse(t.board.time)) / 1000) : 0;

export const newestFirst = (trips: Trip[]) =>
  [...trips].sort((a, b) => Date.parse(b.board.time) - Date.parse(a.board.time));

/** Totals for the month of the given local date, such as "2026-12". */
export function monthStats(trips: Trip[], month: string) {
  const list = trips.filter((t) => t.alight && t.board.time.startsWith(month));
  const used = new Map<string, number>();
  for (const t of list) used.set(t.routeName, (used.get(t.routeName) ?? 0) + 1);
  return {
    trips: list.length,
    metres: list.reduce((sum, t) => sum + t.distanceMetres, 0),
    seconds: list.reduce((sum, t) => sum + tripSeconds(t), 0),
    mostUsed: [...used].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '',
  };
}

export function toCsv(trips: Trip[]): string {
  const cell = (value: string | number) => {
    let text = String(value);
    // a spreadsheet must not run a stop name as a formula
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const rows = newestFirst(trips).map((t) => [
    t.serviceDate, MODE_NAMES[t.mode], t.routeName, t.vehicleLabel,
    t.board.stopName, t.board.platform, t.board.time,
    t.alight?.stopName ?? '', t.alight?.platform ?? '', t.alight?.time ?? '',
    Math.round(t.distanceMetres / 100) / 10,
  ]);
  const head = ['Date', 'Type', 'Route', 'Number', 'Got on', 'Platform', 'Time on', 'Got off', 'Platform', 'Time off', 'Kilometres'];
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

export const toBackup = (trips: Trip[], now: string) =>
  JSON.stringify({ app: 'boarded', schemaVersion: SCHEMA_VERSION, exported: now, trips });

const isEnd = (e: unknown): e is End => {
  const end = e as End;
  return Boolean(
    end && typeof end.stopName === 'string' && typeof end.time === 'string' &&
      !Number.isNaN(Date.parse(end.time)) && Number.isFinite(end.lat) && Number.isFinite(end.lon),
  );
};

export function isTrip(value: unknown): value is Trip {
  const t = value as Trip;
  return Boolean(
    t && typeof t.id === 'string' && t.id && MODES.includes(t.mode) &&
      typeof t.routeName === 'string' && typeof t.vehicleLabel === 'string' &&
      typeof t.serviceDate === 'string' && Number.isFinite(t.distanceMetres) &&
      isEnd(t.board) && (t.alight === null || isEnd(t.alight)) &&
      (t.calls === undefined || (Array.isArray(t.calls) && t.calls.every(isEnd))),
  );
}

/** Reads a backup file, or says why it cannot be used. */
export function readBackup(text: string): { trips: Trip[]; damaged: number } {
  let file: { app?: unknown; schemaVersion?: unknown; trips?: unknown };
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This is not a Boarded backup file.');
  }
  if (file?.app !== 'boarded' || !Array.isArray(file.trips)) {
    throw new Error('This is not a Boarded backup file.');
  }
  if (Number(file.schemaVersion) > SCHEMA_VERSION) {
    throw new Error('This backup was made by a newer version. Update Boarded first.');
  }
  const trips = file.trips.filter(isTrip);
  return { trips, damaged: file.trips.length - trips.length };
}
