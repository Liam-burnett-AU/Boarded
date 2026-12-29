/** The trip under way. The saved times work without a connection. */
import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { lazy } from '../lazy';
import { delayText } from '../live/motion';
import type { Vehicle } from '../live/types';
import { AUTO_ENDED } from './auto';
import { endTime, finishTrip, getOffIndex, localIso, MODE_NAMES, type Trip } from './model';
import { askToNotify, canNotify, notifying } from './notify';
import { activeTrip, tripStore } from './store';
import { useTripVehicle } from './useTripVehicle';
import { useWakeLock } from './wake';

const TripMap = lazy<{ trip: Trip; off: string; vehicle: Vehicle | undefined }>(() => import('./TripMap'));
const ZONE = 'Australia/Brisbane';
const clock = (iso: string) => iso.slice(11, 16);

export function OnBoard() {
  const [trip, setTrip] = useState<Trip | null>();
  const [time, setTime] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [told, setTold] = useState(notifying);
  const wake = useWakeLock();
  const vehicle = useTripVehicle(trip);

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

  if (trip === undefined) return <p class="secondary">{tr("Loading…")}</p>;
  const calls = trip?.calls ?? [];
  if (!trip || !calls.length) {
    return (
      <p class="panel">
        {tr("No trip is under way. Tap a train, bus, ferry or tram on the map, then I’m on this.")}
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
        {tr(MODE_NAMES[trip.mode])} {trip.vehicleLabel}
      </h2>
      <p class="secondary">{tr("{0} · Recording trip", trip.routeName)}</p>
      <section class="panel big">
        <span class="secondary">{tr("Your stop")}</span>
        <strong class="stop-name">{stop.stopName}</strong>
        <strong class="count">{tr("{0} min", left)}</strong>
        <span>
          {tr("Arrives {0}{1}", clock(localIso(arrives, ZONE)), stop.platform && tr(" · Platform {0}", stop.platform))}
        </span>
        <span class={late >= 60 ? 'note' : 'secondary'}>
          {vehicle?.next?.delay != null || trip.delaySeconds ? delayText(late) : tr("Timetable time")}
        </span>
      </section>
      <a class="wide ride-button" href="#/trips/ride">
        {tr("Ride view: big next stop and map")}
      </a>
      <p class="secondary">
        {trip.stayOn
          ? tr("Tap the button below when you get off.")
          : tr("The trip saves itself when you arrive, next time the app is open.")}
      </p>
      <TripMap trip={trip} off={stop.stopId} vehicle={vehicle} fallback={<p class="secondary">{tr("Loading the map…")}</p>} />
      <ol class="stops">
        {coming.map((c, i) => (
          <li>
            <span>
              <strong>{c.stopName}</strong>
              <span class="secondary">{c === stop ? tr("You get off here") : i === 0 ? tr("Next stop") : ''}</span>
            </span>
            <strong class="when">{clock(localIso(Date.parse(c.time) + late * 1000, ZONE))}</strong>
          </li>
        ))}
      </ol>
      <p class="secondary">
        {tr("Got on at {0} at {1}", trip.board.stopName, clock(trip.board.time))}
      </p>
      <label class="picker">
        {tr("Getting off at")}
        <select value={off} onChange={(e) => getOff(+e.currentTarget.value)}>
          {calls.map((c, i) => (
            <option value={i}>{c.stopName}</option>
          ))}
        </select>
      </label>
      {canNotify() && (
        <>
          <button type="button" disabled={told} onClick={() => askToNotify().then(setTold)}>
            {told ? tr("Notifications on ✓") : tr("Notify me before my stop")}
          </button>
          <p class="secondary">{tr("Works while Boarded is open, so keep the screen on.")}</p>
        </>
      )}
      {wake.supported && (
        <>
          <button type="button" aria-pressed={wake.wanted} onClick={() => wake.setWanted(!wake.wanted)}>
            {wake.wanted ? tr("Screen staying on ✓") : tr("Keep the screen on")}
          </button>
          <p class="secondary">
            {wake.refused ? tr("Your phone would not allow it just now.") : tr("Keeping the screen on uses more battery.")}
          </p>
        </>
      )}
      {finishing ? (
        <div class="panel picker">
          <label>
            {tr("Time you got off (blank means now)")}
            <input type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} />
          </label>
          <button type="button" class="wide" onClick={finish}>
            {tr("Save trip")}
          </button>
          <button type="button" onClick={discard}>
            {tr("Don’t save this trip")}
          </button>
        </div>
      ) : (
        <button type="button" class="wide" onClick={() => setFinishing(true)}>
          {tr("I got off, save trip")}
        </button>
      )}
    </>
  );
}
