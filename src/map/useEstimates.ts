/** Stand in positions for replacement buses, worked out from the timetable. */
import { useEffect, useState } from 'preact/hooks';
import type { RouteList, RouteMapFile, Vehicle } from '../live/types';
import { fileName, type Services } from '../timetable/format';
import { localNow } from '../timetable/time';
import { load, loadRoute } from './data';
import { estimatePosition, isReplacement, runningTrips } from './estimate';

export function useEstimates(routes: RouteList, only: string | null): Vehicle[] {
  const [list, setList] = useState<Vehicle[]>([]);
  const wanted = routes.filter((r) => isReplacement(r[2]) && (!only || r[0] === only)).map((r) => r[0]);
  const key = wanted.join();

  useEffect(() => {
    let current = true;
    setList([]);
    if (!wanted.length) return;
    async function work() {
      try {
        const services = await load<Services>('services.json');
        const { date, seconds } = localNow('Australia/Brisbane');
        const found = await Promise.all(
          wanted.map(async (routeId) => {
            const running = runningTrips(await loadRoute(routeId), services, date, seconds);
            if (!running.length) return [];
            const map = await load<RouteMapFile>(`routemap/${fileName(routeId)}.json`);
            return running.flatMap((trip): Vehicle[] => {
              const at = estimatePosition(
                trip,
                seconds,
                (id) => (map.stops[id] ? [map.stops[id]![1], map.stops[id]![2]] : undefined),
                (a, b) => map.hops[`${a}>${b}`],
              );
              if (!at) return [];
              const next = trip.times.findIndex((t) => t > seconds);
              return [{
                id: `est:${trip.tripId}`,
                label: '',
                routeId,
                tripId: trip.tripId,
                lon: at[0],
                lat: at[1],
                time: Math.floor(Date.now() / 1000),
                stopId: trip.stops[Math.max(0, next)]!,
                next: null,
              }];
            });
          }),
        );
        if (current) setList(found.flat());
      } catch (error) {
        console.warn('Replacement buses are unavailable', error);
      }
    }
    void work();
    const timer = window.setInterval(work, 12_000);
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, [key]);

  return list;
}
