/** Which scheduled departures are still to come, using what is live. No browser code here. */
import type { Vehicle } from '../live/types.ts';
import type { BoardEntry } from '../timetable/board.ts';

export interface Arrival extends BoardEntry {
  /** seconds after midnight today, allowing for any known delay */
  expected: number;
  /** seconds late, or null when not known */
  delay: number | null;
  vehicle: Vehicle | undefined;
  /** stops between the vehicle and this one */
  away: number | null;
}

/** calls gives the stop IDs of a trip in order, if the route file has it. */
export function arrivals(
  entries: BoardEntry[],
  vehicles: Map<string, Vehicle>,
  calls: (entry: BoardEntry) => string[] | undefined,
  now: number,
): Arrival[] {
  return entries
    .flatMap((entry): Arrival[] => {
      // tomorrow's run of a trip must not pick up today's vehicle
      const vehicle = entry.time - now < 12 * 3600 ? vehicles.get(entry.tripId) : undefined;
      const stops = vehicle && calls(entry);
      const here = stops?.indexOf(entry.stopId) ?? -1;
      const at = vehicle && stops ? stops.indexOf(vehicle.stopId) : -1;
      const away = here >= 0 && at >= 0 ? here - at : null;
      if (away !== null && away < 0) return []; // it has gone
      const delay = vehicle?.next?.delay ?? null;
      let expected = entry.time + (delay ?? 0);
      if (expected < now - 60) {
        // still shown only when a vehicle proves it has not arrived
        if (away === null) return [];
        expected = now;
      }
      return [{ ...entry, expected, delay, vehicle, away }];
    })
    .sort((a, b) => a.expected - b.expected);
}
