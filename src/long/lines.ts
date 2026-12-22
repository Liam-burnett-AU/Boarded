/** The route each service takes, for the map. Built from the timetable's own station lists. */
import places from './places.json';
import data from './timetables.json';

export interface Line {
  service: string;
  name: string;
  colour: string;
  /** sideways position, so services sharing the coast line sit next to each other */
  slot: number;
  stations: [string, number, number][];
}

// service, which direction of the timetable, label, colour, slot
const LOOK: [string, number, string, string, number][] = [
  ['spirit-of-queensland', 0, 'Spirit of Queensland', '#3f8fe0', 1.5],
  ['spirit-of-the-outback', 0, 'Spirit of the Outback', '#f37021', 0.5],
  ['tilt-train', 0, 'Rockhampton Tilt Train', '#7fa595', -0.5],
  ['tilt-train', 1, 'Bundaberg Tilt Train', '#ffffff', -1.5],
  ['westlander', 0, 'Westlander', '#d9a514', 0],
  ['inlander', 0, 'Inlander', '#9aa0a8', 0],
  ['kuranda', 0, 'Kuranda Scenic Railway', '#2fa862', 0],
  ['gulflander', 0, 'Gulflander', '#d1406a', 0],
];

const positions = places as unknown as Record<string, [number, number]>;

export const LINES: Line[] = LOOK.map(([service, leg, name, colour, slot]) => ({
  service,
  name,
  colour,
  slot,
  stations: data.services
    .find((s) => s.id === service)!
    .legs[leg]!.runs[0]!.stops.map((stop) => {
      const station = String(stop[0]);
      const [lon, lat] = positions[station]!;
      return [station.replace(/ \(.*\)$/, ''), lon, lat];
    }),
}));

/**
 * Cuts each line where the shared coast track ends, so only that part is moved
 * sideways and elsewhere the line runs through its stations.
 */
export function segments(lines: Line[]) {
  return lines.flatMap((line) => {
    const last = line.stations.findIndex((s) => s[0] === 'Rockhampton');
    if (!line.slot || last < 0 || last === line.stations.length - 1) return [line];
    return [
      { ...line, stations: line.stations.slice(0, last + 1) },
      { ...line, slot: 0, stations: line.stations.slice(last) },
    ];
  });
}
