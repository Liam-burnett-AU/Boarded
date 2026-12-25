/** "What am I on?" It only ever suggests: a trip is saved when you say so. */
import { useEffect, useState } from 'preact/hooks';
import { lineName } from '../live/lines';
import { delayText } from '../live/motion';
import { formatClock, localNow } from '../timetable/time';
import { give } from '../trips/give';
import { StartTrip, type Service } from '../trips/StartTrip';
import { useWakeLock } from '../trips/wake';
import { analyse, boardedAt, type Analysis, type Found } from './analyse';
import { SECONDS, useCollect, type Collected } from './collect';
import { phoneSpeed, reason, usable, WALKING } from './score';

const ZONE = 'Australia/Brisbane';
const EARLIEST = 30;
const NOUN = { train: 'train', bus: 'bus', tram: 'tram', ferry: 'ferry' };
const BADGE = { train: 'Train', bus: 'Bus', tram: 'Tram', ferry: 'Ferry' };

const title = (f: Found) =>
  f.candidate.mode === 'train'
    ? `Train ${f.seen.latest.label}`
    : f.candidate.mode === 'ferry'
      ? f.seen.latest.label
      : `${f.candidate.mode === 'bus' ? 'Route' : 'Tram'} ${f.number}`;

const subtitle = (f: Found) =>
  [f.candidate.mode === 'train' ? lineName(f.seen.latest.routeId) : null, f.headsign && `towards ${f.headsign.replace(/ station$/i, '')}`]
    .filter(Boolean)
    .join(', ');

function service(f: Found, start: { lat: number; lon: number }): Service {
  const { date, seconds } = localNow(ZONE);
  const midnight = Date.parse(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}T00:00:00+10:00`);
  // after midnight, times past 24 hours belong to yesterday's service
  const day = (f.stops[0]?.time ?? 0) >= 43_200 && seconds < 43_200 ? midnight - 86_400_000 : midnight;
  return {
    mode: f.candidate.mode,
    routeName: f.candidate.mode === 'train' ? lineName(f.seen.latest.routeId) : f.number,
    vehicleLabel: f.seen.latest.label,
    gtfsTripId: f.candidate.id,
    delaySeconds: f.seen.latest.next?.delay ?? 0,
    from: boardedAt(f, start),
    calls: f.stops.map((s) => ({
      stopId: s.id, stopName: s.name, platform: s.platform, at: day + s.time * 1000, lat: s.lat, lon: s.lon,
    })),
  };
}

/** Everything the matching saw, so it can be tuned against what really happened. */
function Recording({ data, result, at }: { data: Collected; result: Analysis; at: number }) {
  const [truth, setTruth] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);

  async function save() {
    const file = {
      app: 'boarded-test-recording',
      at,
      samples: data.samples,
      candidates: result.candidates,
      guessed: result.found.map((f) => ({ id: f.candidate.id, title: title(f), total: f.total, signals: f.signals, apart: f.apart })),
      verdict: result.verdict,
      truth,
      note,
    };
    setSent(await give(`boarded-test-${Math.round(at)}.json`, JSON.stringify(file), 'application/json'));
  }

  return (
    <details class="panel">
      <summary>Save a test recording</summary>
      <div class="picker">
        <p class="secondary">
          For tuning the guess. The file holds your location over that minute or so. It stays on your phone unless you
          send it.
        </p>
        <label>
          What were you really on?
          <select value={truth} onChange={(e) => setTruth(e.currentTarget.value)}>
            <option value="">Choose</option>
            {result.found.map((f) => (
              <option value={f.candidate.id}>
                {title(f)}, {subtitle(f)}
              </option>
            ))}
            <option value="other">Something not listed</option>
            <option value="none">Nothing, I was not on board</option>
          </select>
        </label>
        <label>
          Notes, such as the train number or where you were
          <input type="text" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
        </label>
        <button type="button" class="wide" disabled={!truth} onClick={save}>
          Save recording
        </button>
        {sent && <p class="secondary">Saved. Send me that file in our chat.</p>}
      </div>
    </details>
  );
}

export function Guess() {
  const [phase, setPhase] = useState<'ready' | 'watching' | 'thinking' | 'done'>('ready');
  const [result, setResult] = useState<Analysis>();
  const [chosen, setChosen] = useState(0);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const { data, elapsed, latest, problem } = useCollect(phase === 'watching');
  const wake = useWakeLock();

  async function finish() {
    setPhase('thinking');
    wake.setWanted(false);
    const now = Date.now() / 1000;
    setAt(now);
    try {
      setResult(await analyse(data.current, now));
      setFailed(false);
    } catch (error) {
      console.warn(error);
      setFailed(true);
    }
    setChosen(0);
    setPhase('done');
  }

  useEffect(() => {
    if (phase === 'watching' && elapsed >= SECONDS) void finish();
  }, [elapsed, phase]);

  const start = () => {
    setResult(undefined);
    wake.setWanted(true);
    setPhase('watching');
  };

  if (phase === 'ready') {
    return (
      <>
        <p class="panel">
          Once you are on board, Boarded watches where you go for about {SECONDS} seconds and works out which service
          matches. Keep the app open while it does.
        </p>
        <button type="button" class="wide" onClick={start}>
          What am I on?
        </button>
        <p class="secondary">Your location stays on this phone. It works best above ground and after you start moving.</p>
      </>
    );
  }

  if (phase === 'watching' || phase === 'thinking') {
    const rough = latest && latest.accuracy > 60;
    return (
      <>
        <section class="panel" aria-live="polite">
          <h2>{phase === 'thinking' ? 'Matching…' : 'Watching where you go…'}</h2>
          <progress max={SECONDS} value={Math.min(elapsed, SECONDS)} aria-label="Time collected" />
          <p class="secondary">
            {Math.max(0, SECONDS - elapsed)} seconds to go.{' '}
            {latest ? `GPS within ${Math.round(latest.accuracy)} m.` : 'Waiting for GPS.'}
          </p>
          {(problem || rough) && <p class="note">{problem || 'The GPS signal is weak. Sit near a window if you can.'}</p>}
        </section>
        {phase === 'watching' && (
          <>
            <button type="button" class="wide" disabled={elapsed < EARLIEST || !latest} onClick={finish}>
              Guess now
            </button>
            <button type="button" onClick={() => (wake.setWanted(false), setPhase('ready'))}>
              Cancel
            </button>
          </>
        )}
      </>
    );
  }

  const found = result?.found ?? [];
  const pick = found[chosen];
  const samples = usable(data.current.samples);
  const moving = phoneSpeed(samples) > WALKING;
  const verdict = result?.verdict ?? 'weak';
  const delay = pick?.seen.latest.next?.delay ?? null;
  const stop = pick && pick.next >= 0 ? pick.stops[pick.next] : undefined;

  return (
    <>
      {failed && <p class="note">The timetable could not be loaded. Check your connection and try again.</p>}
      {!failed && verdict === 'weak' && (
        <p class="panel">
          <strong>I couldn’t tell.</strong>{' '}
          {!samples.length
            ? 'There was no usable GPS signal, which happens in tunnels and under stations.'
            : found.length
              ? 'Nothing matched well. The closest are below.'
              : 'No live vehicle was close enough.'}
        </p>
      )}
      {!moving && found.length > 0 && (
        <p class="note">You have hardly moved, so this is a guess from position only. Try again once you are going.</p>
      )}
      {pick && (
        <>
          <h2>{verdict === 'strong' && chosen === 0 ? `Are you on this ${NOUN[pick.candidate.mode]}?` : 'Is it this one?'}</h2>
          <section class="panel big">
            <strong class="stop-name">{title(pick)}</strong>
            <span>{subtitle(pick)}</span>
            {stop && (
              <span>
                Next stop {stop.name}
                {stop.platform && `, platform ${stop.platform}`}, due {formatClock(stop.time + (delay ?? 0))}
              </span>
            )}
            <span class="secondary">{delay === null ? 'No delay information' : delayText(delay)}</span>
            <span class="secondary">
              {chosen === 0 && verdict === 'strong' ? 'Strong match. ' : ''}
              {reason(pick)}
            </span>
          </section>
          {pick.stops.length > 1 ? (
            <StartTrip key={pick.candidate.id} label="Yes, start my trip" service={service(pick, samples[0]!)} />
          ) : (
            <p class="note">Its stops are not in the timetable, so a trip cannot be started from here.</p>
          )}
        </>
      )}
      {found.length > 1 && (
        <>
          <p>
            <strong>Not that one?</strong>
          </p>
          <ul class="board">
            {found.map((f, i) =>
              i === chosen ? null : (
                <li key={f.candidate.id}>
                  <button type="button" onClick={() => setChosen(i)}>
                    <strong class="badge">{BADGE[f.candidate.mode]}</strong>
                    <span class="where">
                      <strong>{title(f)}</strong>
                      <span class="secondary">{subtitle(f)}</span>
                    </span>
                  </button>
                </li>
              ),
            )}
          </ul>
        </>
      )}
      <a class="row" href="#/map">
        Pick it myself on the map <span aria-hidden="true">›</span>
      </a>
      <button type="button" onClick={start}>
        Try again
      </button>
      {result && <Recording data={data.current} result={result} at={at} />}
    </>
  );
}
