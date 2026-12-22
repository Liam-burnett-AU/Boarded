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
  next: NextStop | null;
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
}

/** data/<region>/reach.json: what is needed to show where a station's trains go. */
export interface Reach {
  /** platform stop ID to station ID, station name and platform number */
  stops: Record<string, [string, string, string]>;
  /** "stationA>stationB" to the track between them, as [lon, lat] pairs */
  hops: Record<string, [number, number][]>;
}

export interface LiveStop {
  name: string;
  platform: string;
  time: number | null;
  delay: number | null;
}

export interface TripResponse {
  generatedAt: number;
  stops: LiveStop[];
}
