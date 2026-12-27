/** What the Worker sends the phone, and the small file it reads to build it. */
export interface NextStop {
  name: string;
  platform: string;
  /** expected arrival, in seconds since 1970 */
  time: number | null;
  /** seconds late, negative when early */
  delay: number | null;
}

export interface Vehicle {
  id: string;
  /** train number, such as "1722" */
  label: string;
  routeId: string;
  tripId: string;
  lat: number;
  lon: number;
  /** when the location was reported, in seconds since 1970 */
  time: number;
  /** the stop it is at or heading to */
  stopId: string;
  next: NextStop | null;
  /** trains only: still on the way in to Central, which matters for through services */
  beforeCity?: boolean;
}

export interface VehiclesResponse {
  generatedAt: number;
  timeZone: string;
  vehicles: Vehicle[];
}

/** data/<region>/live.json, written by the splitter. Keys are IDs without the region. */
export interface LiveIndex {
  region: string;
  timeZone: string;
  /** route id to GTFS route type */
  routes: Record<string, number>;
  /** stops that trains use: id to name and platform */
  railStops: Record<string, [string, string]>;
}

/** data/<region>/rail.json: what the map draws under the trains. */
export interface RailMap {
  /** colour, sideways slot where lines share track, and [lon, lat] pairs */
  lines: [string, number, [number, number][]][];
  /** name, lon, lat, 1 where a line ends, and the stop ID */
  stations: [string, number, number, 0 | 1, string][];
  /** platform number, lon, lat */
  platforms: [string, number, number][];
  /** a closed ring around each station's platforms */
  outlines: [number, number][][];
  /** the track between neighbouring stations, with the lines that run on it */
  hops: [string[], [number, number][]][];
  /** station ID to the lines that call there */
  served: Record<string, string[]>;
  /** by date, "1" for each of `hops` and `stations` that has a train timetabled */
  days: Record<string, { hops: string; stations: string }>;
}

/** data/<region>/reach.json: what is needed to show where a station's trains go. */
export interface Reach {
  /** platform stop ID to station ID, station name and platform number */
  stops: Record<string, [string, string, string]>;
  /** "stationA>stationB" to the track between them, as [lon, lat] pairs */
  hops: Record<string, [number, number][]>;
}

export interface LiveStop {
  id: string;
  /** empty unless it is a train stop */
  name: string;
  platform: string;
  time: number | null;
  delay: number | null;
}

export interface TripResponse {
  generatedAt: number;
  stops: LiveStop[];
}

/** data/<region>/routelist.json: every route that is not a train. id, number, name, GTFS type */
export type RouteList = [string, string, string, number][];

export interface Direction {
  id: number;
  headsign: string;
  /** stop IDs in order, for the most common way of running */
  stops: string[];
  path: [number, number][];
}

/** data/<region>/routemap/<id>.json: one route, ready to draw */
export interface RouteMapFile {
  /** stop ID to name, lon, lat, platform */
  stops: Record<string, [string, number, number, string]>;
  /** direction of each pattern in routes/<id>.json */
  patternDirection: number[];
  directions: Direction[];
  /** "stopA>stopB" to the road or water between them, as [lon, lat] pairs */
  hops: Record<string, [number, number][]>;
}

export type Mode = 'train' | 'bus' | 'ferry' | 'tram';

/** data/<region>/busstops/<cell>.json: id, name, lon, lat, route numbers */
export type BusStopCell = [string, string, number, number, string[]][];

export type Counts = Partial<Record<'train' | 'bus' | 'ferry' | 'tram', number>>;

/** Live stop times for several trips at once, keyed by trip ID. */
export interface UpdatesResponse {
  generatedAt: number;
  trips: Record<string, LiveStop[]>;
}

export interface Alert {
  id: string;
  title: string;
  text: string;
  url: string;
  /** GTFS effect code, such as 1 for no service */
  effect: number;
  /** affected route and stop IDs */
  routes: string[];
  stops: string[];
  /** [start, end] in seconds since 1970; an end of 0 is open ended */
  periods: [number, number][];
}

export interface AlertsResponse {
  generatedAt: number;
  alerts: Alert[];
}
