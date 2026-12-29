/** From here to there. Everything is worked out on the phone. */
import { tr } from '../i18n';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { GO, type Go } from '../fireworks/plan';
import type { Reach } from '../live/types';
import { load } from '../map/data';
import { addDays, formatClock, localNow } from '../timetable/time';
import { loadNetwork } from './data';
import { importantFor } from './important';
import { arriveByPlanner } from './arrive';
import { followRoutes, journeyName, keep, RUN, toggleCommute, savedJourneys, storeJourneys, type SavedJourney } from './saved';
import { savedWarnings, useAlerts, Warnings } from './Warnings';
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
let cached:
  | { date: string; network: Network; plan: ReturnType<typeof planner>; arrive?: ReturnType<typeof arriveByPlanner> }
  | undefined;

export function Planner() {
  const [from, setFrom] = useState(kept.from);
  const [to, setTo] = useState(kept.to);
  const [when, setWhen] = useState('');
  const [arriving, setArriving] = useState(false);
  const [result, setResult] = useState(kept.result);
  const [chosen, setChosen] = useState(kept.chosen);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  Object.assign(kept, { from, to, result, chosen });

  const home = useMemo(() => savedPlace('Home'), [from, to]);

  const [saved, setSaved] = useState(savedJourneys);
  const [stations, setStations] = useState<Reach['stops']>({});
  const alerts = useAlerts(Boolean(result) || saved.length > 0, result);

  useEffect(() => {
    if (!result) return;
    let current = true;
    load<Reach>('reach.json').then((r) => current && setStations(r.stops), () => {});
    return () => {
      current = false;
    };
  }, [result]);

  const remember = (list: SavedJourney[]) => {
    setSaved(list);
    storeJourneys(list);
  };

  async function search(wantedFrom: Place | null = from, wantedTo: Place | null = to, byArrival = arriving) {
    setProblem('');
    if (byArrival && !when) return setProblem(tr("Choose the time you want to get there."));
    let start = wantedFrom;
    if (!start) {
      try {
        start = await myLocation();
        setFrom(start);
      } catch {
        return setProblem(tr("Choose where you are starting from."));
      }
    }
    if (!wantedTo) return setProblem(tr("Choose where you are going."));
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
      let journeys: Journey[];
      if (byArrival) {
        cached.arrive ??= arriveByPlanner(cached.network);
        journeys = cached.arrive(start, wantedTo, seconds);
        // no use suggesting one you would have had to leave for already
        if (date === today.date) journeys = journeys.filter((j) => j.start >= today.seconds);
      } else journeys = cached.plan(start, wantedTo, seconds);
      const { network } = cached;
      setResult({ journeys, stops: new Map(network.stops.map((s) => [s.id, s])), network, date });
      setChosen(journeys.length ? 0 : null);
    } catch (error) {
      console.warn(error);
      setProblem(tr("The timetable for that day could not be loaded. Pick a day within the next week, and check your connection."));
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
    void search(j.from, j.to, false);
  };

  // "Plan again" on the Trips page lands here, and so does the fireworks page
  useEffect(() => {
    const going = sessionStorage.getItem(GO);
    sessionStorage.removeItem(GO);
    if (going) {
      const { name, lat, lon, by } = JSON.parse(going) as Go;
      setTo({ name, lat, lon });
      setArriving(true);
      setWhen(by);
      setResult(null);
      setChosen(null);
      return;
    }
    const wanted = sessionStorage.getItem(RUN);
    sessionStorage.removeItem(RUN);
    const found = saved.find((j) => journeyName(j) === wanted);
    if (found) run(found);
  }, []);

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
  const stationOf = (id: string) => stations[id]?.[0];
  const warnings = (j: Journey) => (Array.isArray(alerts) ? importantFor(alerts, j, midnight, stationOf) : []);
  const current = from && to ? keep(from, to) : null;
  const isSaved = current !== null && saved.some((j) => journeyName(j) === journeyName(current));

  return (
    <>
      {saved.length > 0 && (
        <section class="saved" aria-label={tr("Saved journeys")}>
          <p class="secondary">{tr("Saved journeys")}</p>
          {saved.map((j) => (
            <div class="saved-item" key={journeyName(j)}>
            <div class="saved-row">
              <button type="button" class="place" disabled={busy} onClick={() => run(j)}>
                <strong>{journeyName(j)}</strong>
              </button>
              <button
                type="button"
                aria-label={tr("Remove {0}", journeyName(j))}
                onClick={() => remember(saved.filter((other) => other !== j))}
              >
                ✕
              </button>
            </div>
            <Warnings alerts={savedWarnings(alerts, j)} />
            </div>
          ))}
        </section>
      )}
      <PlacePicker label={tr("From")} value={from} onChange={change(setFrom)} />
      <PlacePicker label={tr("To")} value={to} onChange={change(setTo)} />
      <div class="choices">
        <button
          type="button"
          onClick={() => {
            change(setFrom)(to!);
            setTo(from);
          }}
          disabled={!from || !to}
        >
          {tr("Swap")}
        </button>
        {home && to?.name !== 'Home' && (
          <button type="button" onClick={() => change(setTo)(home)}>
            {tr("Take me home")}
          </button>
        )}
      </div>
      <div class="ways" role="group" aria-label={tr("Time")}>
        <button type="button" class={arriving ? '' : 'on'} aria-pressed={!arriving} onClick={() => setArriving(false)}>
          {tr("Leave at")}
        </button>
        <button type="button" class={arriving ? 'on' : ''} aria-pressed={arriving} onClick={() => setArriving(true)}>
          {tr("Arrive by")}
        </button>
      </div>
      <label class="secondary" for="leave-at">
        {arriving ? tr("When you need to get there") : tr("Leave at (blank means now)")}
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
        {busy ? tr("Searching…") : tr("Find my way")}
      </button>
      {problem && <p class="note">{problem}</p>}

      {result && !result.journeys.length && (
        <p class="panel">{tr("No way there was found for that time. Try another time or a nearby stop.")}</p>
      )}
      {result?.journeys.map((j, i) => (
        <button type="button" class={`option${i === chosen ? ' on' : ''}`} aria-pressed={i === chosen} onClick={() => setChosen(i)}>
          <span class="times-line">
            <strong>
              {tr("{0} to {1}{2}", formatClock(j.start), formatClock(j.end), j.end >= 86400 && j.start < 86400 ? tr(" (next day)") : '')}
            </strong>
            <span>{minutes(j.end - j.start)}</span>
          </span>
          {warnings(j).length > 0 && <span class="note">{tr("⚠ Important alert for this trip")}</span>}
          <span class="secondary">
            {j.legs
              .map((l) => (l.kind === 'walk' ? (j.legs.length === 1 ? tr("Walk all the way") : tr("Walk")) : rideTag(l)))
              .join(' › ')}
          </span>
        </button>
      ))}
      {result && result.journeys.length > 0 && current && (
        <button
          type="button"
          disabled={isSaved}
          onClick={() => {
            const kept = keep(from!, to!, journey, stationOf);
            remember([...saved, kept]);
            followRoutes(kept);
          }}
        >
          {isSaved ? tr("Journey saved") : tr("Save this journey for later")}
        </button>
      )}
      {isSaved && current && (
        <button
          type="button"
          aria-pressed={saved.some((j) => journeyName(j) === journeyName(current) && j.commute)}
          onClick={() => remember(toggleCommute(saved, journeyName(current)))}
        >
          {saved.some((j) => journeyName(j) === journeyName(current) && j.commute)
            ? tr("Saved as a commute ✓")
            : tr("I do this regularly: make it a commute")}
        </button>
      )}
      {isSaved && (
        <p class="secondary">{tr("Its routes are in My routes on Alerts, and it is listed under Trips as planned.")}</p>
      )}
      {journey && (
        <section class="important" aria-live="polite">
          {alerts === 'failed' && <p class="note">{tr("Alerts could not be checked. Look at TransLink before you go.")}</p>}
          {Array.isArray(alerts) && !warnings(journey).length && (
            <p class="secondary">{tr("No closures or major changes for this trip.")}</p>
          )}
          <Warnings alerts={warnings(journey)} />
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
        {tr("Your places stay on this phone. Walking times are estimates from straight line distance, so check the way on foot.")}
      </p>
    </>
  );
}
