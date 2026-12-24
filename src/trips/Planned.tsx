/** Saved journeys on the Trips page. They are plans, so they count only once taken. */
import { useState } from 'preact/hooks';
import { journeyName, RUN, savedJourneys, type SavedJourney } from '../plan/saved';
import { savedWarnings, useAlerts, Warnings } from '../plan/Warnings';
import { formatClock, localNow } from '../timetable/time';
import { distanceAlong, localIso, SCHEMA_VERSION, type End, type TripMode } from './model';
import { tripStore } from './store';

const ZONE = 'Australia/Brisbane';
const MODE: Record<number, TripMode> = { 0: 'tram', 2: 'train', 3: 'bus', 4: 'ferry', 100: 'long' };

/** Records each ride of a journey as taken today, at its planned times. */
async function took(saved: SavedJourney) {
  const date = localNow(ZONE).date;
  const iso = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
  const midnight = Date.parse(`${iso}T00:00:00+10:00`);
  for (const leg of saved.legs ?? []) {
    const end = (stop: typeof leg.from, seconds: number): End => ({
      stopId: stop.id,
      stopName: stop.name.replace(/,? platform \w+$/i, ''),
      platform: /platform (\w+)$/i.exec(stop.name)?.[1] ?? '',
      time: localIso(midnight + seconds * 1000, ZONE),
      lat: stop.lat,
      lon: stop.lon,
    });
    await tripStore.save({
      schemaVersion: SCHEMA_VERSION,
      id: crypto.randomUUID(),
      mode: MODE[leg.type] ?? 'bus',
      routeName: leg.name,
      vehicleLabel: '',
      gtfsTripId: '',
      serviceDate: iso,
      board: end(leg.from, leg.start),
      alight: end(leg.to, leg.end),
      delaySeconds: 0,
      distanceMetres: distanceAlong([leg.from, leg.to]),
      matchConfidence: null,
      confirmedByUser: true,
    });
  }
}

export function Planned({ onTaken }: { onTaken(): void }) {
  const [list] = useState(savedJourneys);
  const [done, setDone] = useState<string[]>([]);
  const alerts = useAlerts(list.length > 0, null);
  if (!list.length) return null;

  return (
    <section class="saved">
      <h2>Planned journeys</h2>
      {list.map((j) => {
        const name = journeyName(j);
        const legs = j.legs ?? [];
        return (
          <div class="panel planned" key={name}>
            <strong>{name}</strong>
            {legs.length > 0 && (
              <span class="secondary">
                {formatClock(legs[0]!.start)} to {formatClock(legs[legs.length - 1]!.end)} ·{' '}
                {legs.map((l) => l.name).join(' › ')}
              </span>
            )}
            <Warnings alerts={savedWarnings(alerts, j)} />
            <div class="choices">
              <a class="chip" href="#/search" onClick={() => sessionStorage.setItem(RUN, name)}>
                Plan again
              </a>
              {legs.length > 0 && (
                <button
                  type="button"
                  disabled={done.includes(name)}
                  onClick={() => {
                    setDone([...done, name]);
                    took(j).then(onTaken, () => setDone(done));
                  }}
                >
                  {done.includes(name) ? 'Added to history' : 'I took this'}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
