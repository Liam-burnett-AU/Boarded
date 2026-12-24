import { useEffect, useState } from 'preact/hooks';
import { addDays, localNow } from '../timetable/time';
import {
  MODE_NAMES, monthStats, newestFirst, readBackup, toBackup, toCsv, tripSeconds, type Trip,
} from './model';
import { Planned } from './Planned';
import { restore, tripStore } from './store';

const ZONE = 'Australia/Brisbane';
const BACKED_UP = 'boarded:trips-at-backup';
const REMIND_EVERY = 20;

const clock = (iso: string) => iso.slice(11, 16);
const duration = (seconds: number) => {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

/** Hands the file to the share sheet on a phone, or downloads it. */
async function give(name: string, text: string, type: string): Promise<boolean> {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch {
      return false; // closed without saving
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return true;
}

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
        setMessage('Saved trips cannot be read on this phone. Private browsing can cause this.');
      },
    );
  useEffect(() => void refresh(), []);

  if (!trips) return <p class="secondary">Loading your trips…</p>;

  const today = localNow(ZONE).date;
  const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
  const done = trips.filter((t) => t.alight);
  const active = trips.find((t) => !t.alight);
  const stats = monthStats(trips, iso(today).slice(0, 7));
  const dayName = (date: string) =>
    date === iso(today)
      ? 'Today'
      : date === iso(addDays(today, -1))
        ? 'Yesterday'
        : new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
            .format(new Date(`${date}T00:00:00Z`));
  const days = Map.groupBy ? [...Map.groupBy(done, (t) => t.board.time.slice(0, 10))] : [['', done] as const];
  const due = done.length - Number(localStorage.getItem(BACKED_UP) ?? 0) >= REMIND_EVERY;

  async function backUp() {
    const ok = await give(`boarded-backup-${today}.json`, toBackup(trips!, new Date().toISOString()), 'application/json');
    if (ok) {
      localStorage.setItem(BACKED_UP, String(done.length));
      setMessage('Backup made. It is not encrypted and holds your travel history, so keep it somewhere private.');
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
      setMessage(error instanceof Error ? error.message : 'That file could not be read.');
    }
  }

  async function bringIn() {
    const added = await restore(tripStore, found!.trips);
    setFound(undefined);
    setMessage(added === 1 ? '1 trip restored.' : `${added} trips restored.`);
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
            <strong>Trip under way</strong>
            <span class="secondary">From {active.board.stopName}</span>
          </span>
          <span aria-hidden="true">›</span>
        </a>
      )}
      <section class="panel totals">
        <div>
          <span class="secondary">Trips this month</span>
          <strong>{stats.trips}</strong>
        </div>
        <div>
          <span class="secondary">Distance</span>
          <strong>{Math.round(stats.metres / 1000)} km</strong>
        </div>
        <div>
          <span class="secondary">Time on board</span>
          <strong>{duration(stats.seconds)}</strong>
        </div>
        <div>
          <span class="secondary">Most used</span>
          <strong>{stats.mostUsed || '—'}</strong>
        </div>
      </section>
      <Planned onTaken={refresh} />
      <a class="row" href="#/trips/add">
        Add a trip yourself <span aria-hidden="true">›</span>
      </a>
      {!done.length && <p class="panel">No trips saved yet. Tap “I’m on this” on a train, bus, ferry or tram.</p>}
      {days.map(([date, list]) => (
        <section>
          {date && <h2>{dayName(date)}</h2>}
          <ul class="departures">
            {list.map((t) => (
              <li key={t.id}>
                <button type="button" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? undefined : t.id)}>
                  <strong class="tag">{MODE_NAMES[t.mode]}</strong>
                  <span>
                    <strong>
                      {t.board.stopName} to {t.alight!.stopName}
                    </strong>
                    <span class="secondary">
                      {t.routeName}, on {clock(t.board.time)}, off {clock(t.alight!.time)}
                    </span>
                  </span>
                  <span>{duration(tripSeconds(t))}</span>
                </button>
                {open === t.id && (
                  <div class="trip-more">
                    <span class="secondary">
                      {t.vehicleLabel && `Number ${t.vehicleLabel}. `}
                      {t.distanceMetres ? `About ${(t.distanceMetres / 1000).toFixed(1)} km.` : ''}
                    </span>
                    <button type="button" onClick={() => remove(t.id)}>
                      Delete this trip
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p class="secondary">Saved only on this phone. Back up before you change phones.</p>
      {due && <p class="note">You have {REMIND_EVERY} or more trips that are not backed up.</p>}
      <div class="choices">
        <button type="button" onClick={backUp} disabled={!trips.length}>
          Back up
        </button>
        <label class="file">
          Restore
          <input type="file" accept=".json,application/json" onChange={(e) => choose(e.currentTarget)} />
        </label>
        <button
          type="button"
          onClick={() => give(`boarded-trips-${today}.csv`, toCsv(done), 'text/csv')}
          disabled={!done.length}
        >
          Spreadsheet (CSV)
        </button>
      </div>
      {found && (
        <div class="panel picker">
          <p>
            {found.fresh} new {found.fresh === 1 ? 'trip' : 'trips'} to restore.{' '}
            {found.trips.length - found.fresh > 0 && `${found.trips.length - found.fresh} already saved. `}
            {found.damaged > 0 && `${found.damaged} could not be read.`}
          </p>
          <button type="button" class="wide" onClick={bringIn} disabled={!found.fresh}>
            Restore
          </button>
          <button type="button" onClick={() => setFound(undefined)}>
            Cancel
          </button>
        </div>
      )}
      {message && <p class="note" role="status">{message}</p>}
      {trips.length > 0 &&
        (wiping ? (
          <div class="panel picker">
            <p>Delete all {trips.length} trips from this phone? This cannot be undone.</p>
            <button type="button" onClick={() => tripStore.clear().then(() => (setWiping(false), refresh()))}>
              Yes, delete everything
            </button>
            <button type="button" class="wide" onClick={() => setWiping(false)}>
              Keep my trips
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setWiping(true)}>
            Delete everything
          </button>
        ))}
    </>
  );
}
