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
  /** [lon, lat] pairs */
  lines: [number, number][][];
  /** name, lon, lat, and 1 where a line ends */
  stations: [string, number, number, 0 | 1][];
  /** platform number, lon, lat */
  platforms: [string, number, number][];
  /** a closed ring around each station's platforms */
  outlines: [number, number][][];
}
