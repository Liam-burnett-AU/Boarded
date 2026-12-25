/** The trip under way. Works without a connection. */
import { useEffect, useState } from 'preact/hooks';
import type { Vehicle, VehiclesResponse } from '../live/types';
import { delayText } from '../live/motion';
import { endTime, finishTrip, localIso, MODE_NAMES, type Trip } from './model';
import { activeTrip, tripStore } from './store';
import { useWakeLock } from './wake';

const clock = (iso: string) => iso.slice(11, 16);

export function OnBoard() {
  const [trip, setTrip] = useState<Trip | null>();
  const [off, setOff] = useState(0);
  const [time, setTime] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [vehicle, setVehicle] = useState<Vehicle>();
  const [now, setNow] = useState(Date.now());
  const [stillOn, setStillOn] = useState(false);
  const wake = useWakeLock();

  useEffect(() => {
    activeTrip().then((t) => {
      setTrip(t ?? null);
      const wanted = Number(localStorage.getItem('boarded:getting-off') ?? NaN);
      const last = (t?.calls?.length ?? 1) - 1;
      setOff(wanted >= 0 && wanted <= last ? wanted : last);
    }, () => setTrip(null));
  }, []);

  // the phone cannot track you when locked, so look at the time again on return
  useEffect(() => {
    const check = () => !document.hidden && (setNow(Date.now()), setStillOn(false));
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(timer);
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
    const timer = window.setInterval(refresh, 20_000);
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
        No trip is under way. Open a train, bus, ferry or tram, choose See every stop, then I’m on this.
      </p>
    );
  }

  const stop = calls[Math.min(off, calls.length - 1)]!;
  const late = vehicle?.next?.delay ?? trip.delaySeconds;
  const arrives = Date.parse(stop.time) + late * 1000;
  const left = Math.max(0, Math.round((arrives - now) / 60_000));
  const coming = calls.slice(0, off + 1).filter((c) => Date.parse(c.time) + late * 1000 > now - 60_000);

  async function finish() {
    const end = endTime(trip!.board.time, time, Date.now(), 'Australia/Brisbane');
    await tripStore.save(finishTrip(trip!, off, end));
    location.hash = '#/trips';
  }

  async function discard() {
    await tripStore.remove(trip!.id);
    location.hash = '#/trips';
  }

  const overdue = now > arrives + 3 * 60_000 && !stillOn && !finishing;

  return (
    <>
      {overdue && (
        <section class="panel install" role="alert">
          <p>
            <strong>Did you get off?</strong> You were due at {stop.stopName} at {clock(localIso(arrives, 'Australia/Brisbane'))}.
          </p>
          <div class="choices">
            <button
              type="button"
              onClick={() => {
                // most likely you left at the time you were due, not just now
                setTime(clock(localIso(arrives, 'Australia/Brisbane')));
                setFinishing(true);
              }}
            >
              Yes, save the trip
            </button>
            <button type="button" onClick={() => setStillOn(true)}>
              Still on board
            </button>
          </div>
        </section>
      )}
      <h2>
        {MODE_NAMES[trip.mode]} {trip.vehicleLabel}
      </h2>
      <p class="secondary">{trip.routeName} · Recording trip</p>
      <section class="panel big">
        <span class="secondary">Your stop</span>
        <strong class="stop-name">{stop.stopName}</strong>
        <strong class="count">{left} min</strong>
        <span>
          Arrives {clock(localIso(arrives, 'Australia/Brisbane'))}
          {stop.platform && ` · Platform ${stop.platform}`}
        </span>
        <span class={late >= 60 ? 'note' : 'secondary'}>
          {vehicle?.next?.delay != null || trip.delaySeconds ? delayText(late) : 'Timetable time'}
        </span>
      </section>
      <ol class="stops">
        {coming.map((c, i) => (
          <li>
            <span>
              <strong>{c.stopName}</strong>
              <span class="secondary">{c === stop ? 'You get off here' : i === 0 ? 'Next stop' : ''}</span>
            </span>
            <strong class="when">{clock(localIso(Date.parse(c.time) + late * 1000, 'Australia/Brisbane'))}</strong>
          </li>
        ))}
      </ol>
      <p class="secondary">
        Got on at {trip.board.stopName} at {clock(trip.board.time)}
      </p>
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
            Got off at
            <select value={off} onChange={(e) => setOff(+e.currentTarget.value)}>
              {calls.map((c, i) => (
                <option value={i}>{c.stopName}</option>
              ))}
            </select>
          </label>
          <label>
            Time (blank means now)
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
