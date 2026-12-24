/** From here to there. Everything is worked out on the phone. */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { paragraphs } from '../alerts/match';
import type { Alert, AlertsResponse, Reach } from '../live/types';
import { load } from '../map/data';
import { addDays, formatClock, localNow } from '../timetable/time';
import { loadNetwork } from './data';
import { importantFor } from './important';
import { journeyName, keep, savedJourneys, storeJourneys, type SavedJourney } from './saved';
import { JourneyView } from './JourneyView';
import { myLocation, PlacePicker, savedPlace } from './PlacePicker';
import { planner, type Journey, type Network, type Place, type Stop } from './raptor';
import { minutes, rideTag } from './words';

const ZONE = 'Australia/Brisbane';

interface Result {
  journeys: Journey[];
  stops: Map<string, Stop>;
  network: Network;
  date: string;
}

// kept while moving between tabs
const kept: { from: Place | null; to: Place | null; result: Result | null; chosen: number | null } = {
  from: null,
  to: null,
  result: null,
  chosen: null,
};
let cached: { date: string; network: Network; plan: ReturnType<typeof planner> } | undefined;

export function Planner() {
  const [from, setFrom] = useState(kept.from);
  const [to, setTo] = useState(kept.to);
  const [when, setWhen] = useState('');
  const [result, setResult] = useState(kept.result);
  const [chosen, setChosen] = useState(kept.chosen);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  Object.assign(kept, { from, to, result, chosen });

  const home = useMemo(() => savedPlace('Home'), [from, to]);

  const [saved, setSaved] = useState(savedJourneys);
  const [alerts, setAlerts] = useState<Alert[] | 'failed'>();
  const [stations, setStations] = useState<Reach['stops']>({});

  useEffect(() => {
    if (!result) return;
    let current = true;
    // every alert is fetched and sifted here, so the journey is never sent
    fetch('./api/seq/alerts')
      .then((r) => (r.ok ? (r.json() as Promise<AlertsResponse>) : Promise.reject(new Error(`Alerts ${r.status}`))))
      .then((r) => current && setAlerts(r.alerts))
      .catch(() => current && setAlerts('failed'));
    load<Reach>('reach.json').then((r) => current && setStations(r.stops), () => {});
    return () => {
      current = false;
    };
  }, [result]);

  const remember = (list: SavedJourney[]) => {
    setSaved(list);
    storeJourneys(list);
  };

  async function search(wantedFrom: Place | null = from, wantedTo: Place | null = to) {
    setProblem('');
    let start = wantedFrom;
    if (!start) {
      try {
        start = await myLocation();
        setFrom(start);
      } catch {
        return setProblem('Choose where you are starting from.');
      }
    }
    if (!wantedTo) return setProblem('Choose where you are going.');
    setBusy(true);
    try {
      const today = localNow(ZONE);
      // "2026-12-23T08:15" from the date and time box
      const date = when ? when.slice(0, 10).replaceAll('-', '') : today.date;
      const seconds = when ? +when.slice(11, 13) * 3600 + +when.slice(14, 16) * 60 : today.seconds;
      if (cached?.date !== date) {
        const network = await loadNetwork(date);
        cached = { date, network, plan: planner(network) };
      }
      // let the button show "Searching" before the work starts
      await new Promise((done) => setTimeout(done, 20));
      const journeys = cached.plan(start, wantedTo, seconds);
      const { network } = cached;
      setResult({ journeys, stops: new Map(network.stops.map((s) => [s.id, s])), network, date });
      setChosen(journeys.length ? 0 : null);
    } catch (error) {
      console.warn(error);
      setProblem('The timetable for that day could not be loaded. Pick a day within the next week, and check your connection.');
    } finally {
      setBusy(false);
    }
  }

  const change = (set: (p: Place) => void) => (place: Place) => {
    set(place);
    setResult(null);
    setChosen(null);
  };

  const run = (j: SavedJourney) => {
    setFrom(j.from);
    setTo(j.to);
    setResult(null);
    setChosen(null);
    void search(j.from, j.to);
  };

  const now = localNow(ZONE);
  const journey = chosen !== null ? result?.journeys[chosen] : undefined;
  const limit = (days: number) => {
    const d = addDays(now.date, days);
    return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
  };

  // start of the planned day in Brisbane, which has no daylight saving
  const midnight = result
    ? Date.parse(`${result.date.slice(0, 4)}-${result.date.slice(4, 6)}-${result.date.slice(6)}T00:00:00+10:00`) / 1000
    : 0;
  const warnings = (j: Journey) =>
    Array.isArray(alerts) ? importantFor(alerts, j, midnight, (id) => stations[id]?.[0]) : [];
  const current = from && to ? keep(from, to) : null;
  const isSaved = current !== null && saved.some((j) => journeyName(j) === journeyName(current));

  return (
    <>
      {saved.length > 0 && (
        <section class="saved" aria-label="Saved journeys">
          <p class="secondary">Saved journeys</p>
          {saved.map((j) => (
            <div class="saved-row" key={journeyName(j)}>
              <button type="button" class="place" disabled={busy} onClick={() => run(j)}>
                <strong>{journeyName(j)}</strong>
              </button>
              <button
                type="button"
                aria-label={`Remove ${journeyName(j)}`}
                onClick={() => remember(saved.filter((other) => other !== j))}
              >
                ✕
              </button>
            </div>
          ))}
        </section>
      )}
      <PlacePicker label="From" value={from} onChange={change(setFrom)} />
      <PlacePicker label="To" value={to} onChange={change(setTo)} />
      <div class="choices">
        <button
          type="button"
          onClick={() => {
            change(setFrom)(to!);
            setTo(from);
          }}
          disabled={!from || !to}
        >
          Swap
        </button>
        {home && to?.name !== 'Home' && (
          <button type="button" onClick={() => change(setTo)(home)}>
            Take me home
          </button>
        )}
      </div>
      <label class="secondary" for="leave-at">
        Leave at (blank means now)
      </label>
      <input
        id="leave-at"
        type="datetime-local"
        value={when}
        min={`${limit(0)}T00:00`}
        max={`${limit(6)}T23:59`}
        onInput={(e) => setWhen(e.currentTarget.value)}
      />
      <button type="button" class="wide" disabled={busy} onClick={() => search()}>
        {busy ? 'Searching…' : 'Find my way'}
      </button>
      {problem && <p class="note">{problem}</p>}

      {result && !result.journeys.length && (
        <p class="panel">No way there was found for that time. Try another time or a nearby stop.</p>
      )}
      {result?.journeys.map((j, i) => (
        <button type="button" class={`option${i === chosen ? ' on' : ''}`} aria-pressed={i === chosen} onClick={() => setChosen(i)}>
          <span class="times-line">
            <strong>
              {formatClock(j.start)} to {formatClock(j.end)}
              {j.end >= 86400 && j.start < 86400 ? ' (next day)' : ''}
            </strong>
            <span>{minutes(j.end - j.start)}</span>
          </span>
          {warnings(j).length > 0 && <span class="note">⚠ Important alert for this trip</span>}
          <span class="secondary">
            {j.legs
              .map((l) => (l.kind === 'walk' ? (j.legs.length === 1 ? 'Walk all the way' : 'Walk') : rideTag(l)))
              .join(' › ')}
          </span>
        </button>
      ))}
      {result && result.journeys.length > 0 && current && (
        <button type="button" disabled={isSaved} onClick={() => remember([...saved, current])}>
          {isSaved ? 'Journey saved' : 'Save this journey for later'}
        </button>
      )}
      {journey && (
        <section class="important" aria-live="polite">
          {alerts === 'failed' && <p class="note">Alerts could not be checked. Look at TransLink before you go.</p>}
          {Array.isArray(alerts) && !warnings(journey).length && (
            <p class="secondary">No closures or major changes for this trip.</p>
          )}
          {warnings(journey).map((a) => (
            <article class="panel alert warning" key={a.id}>
              <h2>⚠ {a.title}</h2>
              <details>
                <summary>Details</summary>
                <p>{paragraphs(a.text)}</p>
                {a.url && (
                  <p>
                    <a href={a.url} target="_blank" rel="noopener">
                      Read on TransLink
                    </a>
                  </p>
                )}
              </details>
            </article>
          ))}
        </section>
      )}
      {journey && result && (
        <JourneyView
          journey={journey}
          stops={result.stops}
          network={result.network}
          now={result.date === now.date ? now.seconds : null}
        />
      )}
      <p class="secondary">
        Your places stay on this phone. Walking times are estimates from straight line distance, so check the way on foot.
      </p>
    </>
  );
}
