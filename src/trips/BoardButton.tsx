/** "I'm on this", from anywhere a service is shown, with or without a live position. */
import { useEffect, useState } from 'preact/hooks';
import { lineName } from '../live/lines';
import type { RouteMapFile, Vehicle } from '../live/types';
import { load, loadReach, loadRoute } from '../map/data';
import { scheduledStops, type StopNames, type TripStop } from '../map/journeys';
import { fileName, type RouteFile } from '../timetable/format';
import { localNow } from '../timetable/time';
import type { TripMode } from './model';
import { StartTrip, type Service } from './StartTrip';

const ZONE = 'Australia/Brisbane';
const MODE: Record<number, TripMode> = { 0: 'tram', 2: 'train', 3: 'bus', 4: 'ferry' };

interface Props {
  tripId: string;
  routeId: string;
  vehicle?: Vehicle | undefined;
  label?: string;
}

export function BoardButton({ tripId, routeId, vehicle, label }: Props) {
  const [found, setFound] = useState<{ file: RouteFile; stops: TripStop[] }>();

  useEffect(() => {
    let current = true;
    setFound(undefined);
    (async () => {
      const file = await loadRoute(routeId);
      let names: StopNames;
      if (file.type === 2) names = (await loadReach()).stops;
      else {
        const map = await load<RouteMapFile>(`routemap/${fileName(routeId)}.json`);
        names = Object.fromEntries(
          Object.entries(map.stops).map(([id, [name, , , platform]]) => [id, [id, name, platform]]),
        );
      }
      const stops = scheduledStops(file, tripId, names);
      if (current && stops) setFound({ file, stops });
    })().catch((error: unknown) => console.warn('This service cannot be boarded', error));
    return () => {
      current = false;
    };
  }, [tripId, routeId]);

  if (!found) return null;
  const { file, stops } = found;
  const { seconds } = localNow(ZONE);
  const today = Math.round(Date.now() / 1000 - seconds) * 1000;
  // just after midnight, times past 24 hours belong to yesterday's service
  const midnight = stops[0]!.time >= 43_200 && seconds < 43_200 ? today - 86_400_000 : today;
  const now = (Date.now() - midnight) / 1000;
  if (!vehicle && stops[stops.length - 1]!.time + 1800 < now) return null;

  const heading = vehicle ? stops.findIndex((s) => s.id === vehicle.stopId) : -1;
  const gone = stops.filter((s) => s.time <= now).length - 1;
  const service: Service = {
    mode: MODE[file.type] ?? 'bus',
    routeId,
    routeName: file.type === 2 ? lineName(routeId) : file.shortName,
    vehicleLabel: vehicle?.label ?? '',
    gtfsTripId: tripId,
    delaySeconds: vehicle?.next?.delay ?? 0,
    from: Math.max(0, Math.min(stops.length - 2, heading > 0 ? heading - 1 : gone)),
    calls: stops.map((s) => ({
      stopId: s.id,
      stopName: s.name,
      platform: s.platform,
      at: midnight + s.time * 1000,
    })),
  };
  return <StartTrip key={tripId} service={service} {...(label && { label })} />;
}
