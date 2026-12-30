import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { addDays, localNow } from '../timetable/time';
import {
  MODE_NAMES, monthStats, newestFirst, readBackup, toBackup, toCsv, tripSeconds, type Trip,
} from './model';
import { AUTO_ENDED } from './auto';
import { give } from './give';
import { Planned } from './Planned';
import { restore, tripStore } from './store';

const ZONE = 'Australia/Brisbane';
const BACKED_UP = 'boarded:trips-at-backup';
const REMIND_EVERY = 20;

const clock = (iso: string) => iso.slice(11, 16);
const duration = (seconds: number) => {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? tr('{0} min', minutes) : tr('{0} h {1} min', Math.floor(minutes / 60), minutes % 60);
};

export function MyTrips() {
  const [trips, setTrips] = useState<Trip[]>();
  const [open, setOpen] = useState<string>();
  const [message, setMessage] = useState('');
  const [found, setFound] = useState<{ trips: Trip[]; fresh: number; damaged: number }>();
  const [wiping, setWiping] = useState(false);

  const refresh = () =>
    tripStore.all().then(
      (list) => setTrips(newestFirst(list)),
      () => {
        setTrips([]);
        setMessage(tr("Saved trips cannot be read on this phone. Private browsing can cause this."));
      },
    );
  useEffect(() => {
    void refresh();
    // a trip can be ended for you while this page is open
    window.addEventListener(AUTO_ENDED, refresh);
    return () => window.removeEventListener(AUTO_ENDED, refresh);
  }, []);

  if (!trips) return <p class="secondary">{tr("Loading your trips…")}</p>;

  const today = localNow(ZONE).date;
  const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
  const done = trips.filter((t) => t.alight);
  const active = trips.find((t) => !t.alight);
  const stats = monthStats(trips, iso(today).slice(0, 7));
  const dayName = (date: string) =>
    date === iso(today)
      ? tr("Today")
      : date === iso(addDays(today, -1))
        ? tr("Yesterday")
        : new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
            .format(new Date(`${date}T00:00:00Z`));
  const days = Map.groupBy ? [...Map.groupBy(done, (t) => t.board.time.slice(0, 10))] : [['', done] as const];
  const due = done.length - Number(localStorage.getItem(BACKED_UP) ?? 0) >= REMIND_EVERY;

  async function backUp() {
    const ok = await give(`boarded-backup-${today}.json`, toBackup(trips!, new Date().toISOString()), 'application/json');
    if (ok) {
      localStorage.setItem(BACKED_UP, String(done.length));
      setMessage(tr("Backup made. It is not encrypted and holds your travel history, so keep it somewhere private."));
    }
  }

  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setMessage('');
    try {
      const backup = readBackup(await file.text());
      const have = new Set(trips!.map((t) => t.id));
      setFound({ ...backup, fresh: backup.trips.filter((t) => !have.has(t.id)).length });
    } catch (error) {
      setFound(undefined);
      setMessage(error instanceof Error ? error.message : tr("That file could not be read."));
    }
  }

  async function bringIn() {
    const added = await restore(tripStore, found!.trips);
    setFound(undefined);
    setMessage(added === 1 ? tr("1 trip restored.") : tr("{0} trips restored.", added));
    await refresh();
  }

  async function remove(id: string) {
    await tripStore.remove(id);
    await refresh();
  }

  return (
    <>
      {active && (
        <a class="row current" href="#/trips/onboard">
          <span>
            <strong>{tr("Trip under way")}</strong>
            <span class="secondary">{tr("From {0}", active.board.stopName)}</span>
          </span>
          <span aria-hidden="true">›</span>
        </a>
      )}
      <section class="panel totals">
        <div>
          <span class="secondary">{tr("Trips this month")}</span>
          <strong>{stats.trips}</strong>
        </div>
        <div>
          <span class="secondary">{tr("Distance")}</span>
          <strong>{tr("{0} km", Math.round(stats.metres / 1000))}</strong>
        </div>
        <div>
          <span class="secondary">{tr("Time on board")}</span>
          <strong>{duration(stats.seconds)}</strong>
        </div>
        <div>
          <span class="secondary">{tr("Most used")}</span>
          <strong>{stats.mostUsed || '—'}</strong>
        </div>
      </section>
      <a class="row" href="#/trips/map">
        {tr('My travel map')} <span aria-hidden="true">›</span>
      </a>
      <Planned onTaken={refresh} />
      <a class="row" href="#/guess">
        {tr("What am I on? ")} <span aria-hidden="true">›</span>
      </a>
      <a class="row" href="#/trips/add">
        {tr("Add a trip yourself ")} <span aria-hidden="true">›</span>
      </a>
      {!done.length && <p class="panel">{tr("No trips saved yet. Tap “I’m on this” on a train, bus, ferry or tram.")}</p>}
      {days.map(([date, list]) => (
        <section>
          {date && <h2>{dayName(date)}</h2>}
          <ul class="departures">
            {list.map((t) => (
              <li key={t.id}>
                <button type="button" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? undefined : t.id)}>
                  <strong class="tag">{tr(MODE_NAMES[t.mode])}</strong>
                  <span>
                    <strong>
                      {tr("{0} to {1}", t.board.stopName, t.alight!.stopName)}
                    </strong>
                    <span class="secondary">
                      {tr("{0}, on {1}, off {2}", t.routeName, clock(t.board.time), clock(t.alight!.time))}
                    </span>
                  </span>
                  <span>{duration(tripSeconds(t))}</span>
                </button>
                {open === t.id && (
                  <div class="trip-more">
                    <span class="secondary">
                      {t.vehicleLabel && tr("Number {0}. ", t.vehicleLabel)}
                      {t.distanceMetres ? tr("About {0} km.", (t.distanceMetres / 1000).toFixed(1)) : ''}
                    </span>
                    <button type="button" onClick={() => remove(t.id)}>
                      {tr("Delete this trip")}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p class="secondary">{tr("Saved only on this phone. Back up before you change phones.")}</p>
      {due && <p class="note">{tr("You have {0} or more trips that are not backed up.", REMIND_EVERY)}</p>}
      <div class="choices">
        <button type="button" onClick={backUp} disabled={!trips.length}>
          {tr("Back up")}
        </button>
        <label class="file">
          {tr("Restore")}
          <input type="file" accept=".json,application/json" onChange={(e) => choose(e.currentTarget)} />
        </label>
        <button
          type="button"
          onClick={() => give(`boarded-trips-${today}.csv`, toCsv(done), 'text/csv')}
          disabled={!done.length}
        >
          {tr("Spreadsheet (CSV)")}
        </button>
      </div>
      {found && (
        <div class="panel picker">
          <p>
            {tr("{0} new {1} to restore. {2}{3}", found.fresh, found.fresh === 1 ? 'trip' : 'trips', found.trips.length - found.fresh > 0 && tr("{0} already saved. ", found.trips.length - found.fresh), found.damaged > 0 && tr("{0} could not be read.", found.damaged))}
          </p>
          <button type="button" class="wide" onClick={bringIn} disabled={!found.fresh}>
            {tr("Restore")}
          </button>
          <button type="button" onClick={() => setFound(undefined)}>
            {tr("Cancel")}
          </button>
        </div>
      )}
      {message && <p class="note" role="status">{message}</p>}
      {trips.length > 0 &&
        (wiping ? (
          <div class="panel picker">
            <p>{tr("Delete all {0} trips from this phone? This cannot be undone.", trips.length)}</p>
            <button type="button" onClick={() => tripStore.clear().then(() => (setWiping(false), refresh()))}>
              {tr("Yes, delete everything")}
            </button>
            <button type="button" class="wide" onClick={() => setWiping(false)}>
              {tr("Keep my trips")}
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setWiping(true)}>
            {tr("Delete everything")}
          </button>
        ))}
    </>
  );
}
