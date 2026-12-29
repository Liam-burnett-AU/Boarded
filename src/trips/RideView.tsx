/** A screen to glance at while riding: the next stop beside the map, staying on. */
import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { lazy } from '../lazy';
import type { Vehicle } from '../live/types';
import { AUTO_ENDED } from './auto';
import { getOffIndex, localIso, MODE_NAMES, type Trip } from './model';
import { activeTrip } from './store';
import { useTripVehicle } from './useTripVehicle';
import { useWakeLock } from './wake';

const TripMap = lazy<{ trip: Trip; off: string; vehicle: Vehicle | undefined; ride: { late: number } }>(
  () => import('./TripMap'),
);

export function RideView({ onBack }: { onBack(): void }) {
  const [trip, setTrip] = useState<Trip | null>();
  const [now, setNow] = useState(Date.now());
  const vehicle = useTripVehicle(trip);
  const wake = useWakeLock();

  const reload = () => activeTrip().then((t) => setTrip(t ?? null), () => setTrip(null));
  useEffect(() => {
    void reload();
    wake.setWanted(true);
    window.addEventListener(AUTO_ENDED, reload);
    const tick = window.setInterval(() => setNow(Date.now()), 5000);
    return () => {
      window.removeEventListener(AUTO_ENDED, reload);
      window.clearInterval(tick);
    };
  }, []);

  const calls = trip?.calls ?? [];
  const off = trip ? getOffIndex(trip) : 0;
  const late = vehicle?.next?.delay ?? trip?.delaySeconds ?? 0;
  const due = (i: number) => Date.parse(calls[i]!.time) + late * 1000;
  // the vehicle knows best which stop is next; otherwise the times do
  const heading = vehicle ? calls.findIndex((c) => c.stopId === vehicle.stopId) : -1;
  const timed = calls.findIndex((_, i) => due(i) > now - 30_000);
  const next = heading >= 0 ? heading : timed < 0 ? calls.length - 1 : timed;
  const shown = Math.min(next, off);
  const minutes = calls.length ? Math.max(0, Math.round((due(shown) - now) / 60_000)) : 0;
  const after = off - shown;

  return (
    <div class="ride">
      <div class="ride-top">
        <button type="button" class="back" onClick={onBack}>
          <span aria-hidden="true">‹</span> {tr(" Back")}
        </button>
        <span class="secondary">
          {trip && `${tr(MODE_NAMES[trip.mode])} ${trip.vehicleLabel} · ${trip.routeName}`}
        </span>
        <span class="secondary">
          {!wake.supported || wake.refused ? tr("Screen may sleep") : tr("Screen on")}
        </span>
      </div>

      {trip && calls.length ? (
        <div class="ride-body">
          <section class={after === 0 ? 'ride-next off' : 'ride-next'} aria-live="polite">
            <span class="secondary">{after === 0 ? tr("Get off next") : tr("Next stop")}</span>
            <strong class="ride-stop">{calls[shown]!.stopName}</strong>
            <strong class="ride-count">{minutes < 1 ? tr("Now") : `${minutes} min`}</strong>
            <span>
              {localIso(due(shown), 'Australia/Brisbane').slice(11, 16)}
              {calls[shown]!.platform && tr(" · Platform {0}", calls[shown]!.platform)}
            </span>
            {after > 0 && (
              <span class="secondary">
                {tr("You get off at {0}, {1} {2} later", calls[off]!.stopName, after, after === 1 ? 'stop' : 'stops')}
              </span>
            )}
          </section>
          <TripMap
            trip={trip}
            off={calls[off]!.stopId}
            vehicle={vehicle}
            ride={{ late }}
            fallback={<p class="secondary">{tr("Loading the map…")}</p>}
          />
        </div>
      ) : (
        <p class="panel">{trip === undefined ? tr("Loading…") : tr("No trip is under way. Your trips are in the Trips tab.")}</p>
      )}
    </div>
  );
}
