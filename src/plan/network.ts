/** Unpacks one day's files into what the route finder reads. */
import type { PlanDay, PlanStops } from '../timetable/planfile.ts';
import type { Network, Pattern, Stop } from './raptor.ts';

export function buildNetwork(stops: PlanStops, day: PlanDay): Network {
  return {
    stops: stops.map(([id, name, lat, lon]): Stop => ({ id, name, lat, lon })),
    patterns: day.patterns.map((p): Pattern => {
      const [routeId, number, type] = day.routes[p.route]!;
      return {
        routeId,
        number,
        type,
        stops: p.stops,
        trips: p.trips.map(([start, profile, id]) => ({
          id: `${routeId.split(':')[0]}:${id}`,
          start,
          offsets: day.profiles[profile]!,
        })),
      };
    }),
  };
}
