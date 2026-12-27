/** The trip under way. The saved times work without a connection. */
import { useEffect, useState } from 'preact/hooks';
import { lazy } from '../lazy';
import { delayText } from '../live/motion';
import type { Vehicle, VehiclesResponse } from '../live/types';
import { AUTO_ENDED } from './auto';
import { endTime, finishTrip, getOffIndex, localIso, MODE_NAMES, type Trip } from './model';
import { askToNotify, canNotify, notifying } from './notify';
import { activeTrip, tripStore } from './store';
import { useWakeLock } from './wake';

const TripMap = lazy<{ trip: Trip; off: string; vehicle: Vehicle | undefined }>(() => import('./TripMap'));
const ZONE = 'Australia/Brisbane';
const clock = (iso: string) => iso.slice(11, 16);

export function OnBoard() {
  const [trip, setTrip] = useState<Trip | null>();
  const [time, setTime] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [vehicle, setVehicle] = useState<Vehicle>();
  const [now, setNow] = useState(Date.now());
  const [told, setTold] = useState(notifying);
  const wake = useWakeLock();

  const reload = () => activeTrip().then((t) => setTrip(t ?? null), () => setTrip(null));
  useEffect(() => {
    void reload();
    window.addEventListener(AUTO_ENDED, reload);
    const tick = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      window.removeEventListener(AUTO_ENDED, reload);
      window.clearInterval(tick);
    };
  }, []);

  useEffect(() => {
    if (!trip || trip.mode === 'long') return;
    let current = true;
    async function refresh() {
      setNow(Date.now());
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

  if (trip === undefined) return <p class="secondary">Loading…</p>;
  const calls = trip?.calls ?? [];
  if (!trip || !calls.length) {
    return (
      <p class="panel">
        No trip is under way. Tap a train, bus, ferry or tram on the map, then I’m on this.
      </p>
    );
  }

  const off = getOffIndex(trip);
  const stop = calls[off]!;
  const late = vehicle?.next?.delay ?? trip.delaySeconds;
  const arrives = Date.parse(stop.time) + late * 1000;
  const left = Math.max(0, Math.round((arrives - now) / 60_000));
  const coming = calls.slice(0, off + 1).filter((c) => Date.parse(c.time) + late * 1000 > now - 60_000);
  const getOff = (index: number) => {
    const next = { ...trip, gettingOff: index };
    setTrip(next);
    void tripStore.save(next);
  };

  async function finish() {
    await tripStore.save(finishTrip(trip!, off, endTime(trip!.board.time, time, Date.now(), ZONE)));
    location.hash = '#/trips';
  }

  async function discard() {
    await tripStore.remove(trip!.id);
    location.hash = '#/trips';
  }

  return (
    <>
      <h2>
        {MODE_NAMES[trip.mode]} {trip.vehicleLabel}
      </h2>
      <p class="secondary">{trip.routeName} · Recording trip</p>
      <section class="panel big">
        <span class="secondary">Your stop</span>
        <strong class="stop-name">{stop.stopName}</strong>
        <strong class="count">{left} min</strong>
        <span>
          Arrives {clock(localIso(arrives, ZONE))}
          {stop.platform && ` · Platform ${stop.platform}`}
        </span>
        <span class={late >= 60 ? 'note' : 'secondary'}>
          {vehicle?.next?.delay != null || trip.delaySeconds ? delayText(late) : 'Timetable time'}
        </span>
      </section>
      <p class="secondary">
        {trip.stayOn
          ? 'Tap the button below when you get off.'
          : 'The trip saves itself when you arrive, next time the app is open.'}
      </p>
      <TripMap trip={trip} off={stop.stopId} vehicle={vehicle} fallback={<p class="secondary">Loading the map…</p>} />
      <ol class="stops">
        {coming.map((c, i) => (
          <li>
            <span>
              <strong>{c.stopName}</strong>
              <span class="secondary">{c === stop ? 'You get off here' : i === 0 ? 'Next stop' : ''}</span>
            </span>
            <strong class="when">{clock(localIso(Date.parse(c.time) + late * 1000, ZONE))}</strong>
          </li>
        ))}
      </ol>
      <p class="secondary">
        Got on at {trip.board.stopName} at {clock(trip.board.time)}
      </p>
      <label class="picker">
        Getting off at
        <select value={off} onChange={(e) => getOff(+e.currentTarget.value)}>
          {calls.map((c, i) => (
            <option value={i}>{c.stopName}</option>
          ))}
        </select>
      </label>
      {canNotify() && (
        <>
          <button type="button" disabled={told} onClick={() => askToNotify().then(setTold)}>
            {told ? 'Notifications on ✓' : 'Notify me before my stop'}
          </button>
          <p class="secondary">Works while Boarded is open, so keep the screen on.</p>
        </>
      )}
      {wake.supported && (
        <>
          <button type="button" aria-pressed={wake.wanted} onClick={() => wake.setWanted(!wake.wanted)}>
            {wake.wanted ? 'Screen staying on ✓' : 'Keep the screen on'}
          </button>
          <p class="secondary">
            {wake.refused ? 'Your phone would not allow it just now.' : 'Keeping the screen on uses more battery.'}
          </p>
        </>
      )}
      {finishing ? (
        <div class="panel picker">
          <label>
            Time you got off (blank means now)
            <input type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} />
          </label>
          <button type="button" class="wide" onClick={finish}>
            Save trip
          </button>
          <button type="button" onClick={discard}>
            Don’t save this trip
          </button>
        </div>
      ) : (
        <button type="button" class="wide" onClick={() => setFinishing(true)}>
          I got off, save trip
        </button>
      )}
    </>
  );
}
