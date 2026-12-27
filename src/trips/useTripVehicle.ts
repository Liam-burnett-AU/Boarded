/** The live report for the service you are on, when it sends one. */
import { useEffect, useState } from 'preact/hooks';
import type { Vehicle, VehiclesResponse } from '../live/types';
import type { Trip } from './model';

export function useTripVehicle(trip: Trip | null | undefined): Vehicle | undefined {
  const [vehicle, setVehicle] = useState<Vehicle>();

  useEffect(() => {
    if (!trip || trip.mode === 'long') return;
    let current = true;
    async function refresh() {
      try {
        // every vehicle of this type is asked for, so the server cannot tell which one you are on
        const response = await fetch(`./api/seq/vehicles?mode=${trip!.mode}`);
        if (!response.ok) return;
        const data: VehiclesResponse = await response.json();
        if (current) setVehicle(data.vehicles.find((v) => v.tripId === trip!.gtfsTripId));
      } catch {
        // the saved times still stand
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, [trip?.id]);

  return vehicle;
}
