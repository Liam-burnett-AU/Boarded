import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import type { Alert, AlertsResponse } from '../live/types';
import { load } from '../map/data';
import type { PlanStops } from '../timetable/planfile';
import { tripStore } from '../trips/store';
import { concerns, isNow, labelsOf, paragraphs, sortAlerts, startsAt, tidy } from './match';

const ZONE = 'Australia/Brisbane';
const FOLLOWED = 'boarded:routes';
const LAST = 'boarded:alerts';

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

const day = (seconds: number) =>
  new Intl.DateTimeFormat('en-AU', { timeZone: ZONE, weekday: 'short', day: 'numeric', month: 'short' })
    .format(seconds * 1000);

export function Alerts() {
  const [data, setData] = useState<AlertsResponse | null>(() => read(LAST, null));
  const [problem, setProblem] = useState(false);
  const [followed, setFollowed] = useState<string[]>(() => read(FOLLOWED, []));
  const [ridden, setRidden] = useState<string[]>([]);
  const [showMine, setShowMine] = useState<boolean>();
  const [stopNames, setStopNames] = useState(new Map<string, string>());

  useEffect(() => {
    let current = true;
    // your routes are worked out here, so the server never learns them
    tripStore.all().then(
      (trips) => current && setRidden([...new Set(trips.map((t) => t.routeName))]),
      () => {},
    );
    async function refresh() {
      try {
        const response = await fetch('./api/seq/alerts');
        if (!response.ok) throw new Error(`Alerts ${response.status}`);
        const body: AlertsResponse = await response.json();
        if (!current) return;
        setData(body);
        setProblem(false);
        localStorage.setItem(LAST, JSON.stringify(body));
      } catch (error) {
        console.warn(error);
        if (current) setProblem(true);
      }
    }
    void refresh();
    const timer = window.setInterval(() => !document.hidden && refresh(), 120_000);
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, []);

  // alerts that name only stops need their names looked up
  useEffect(() => {
    if (!data?.alerts.some((a) => !a.routes.length && a.stops.length)) return;
    load<PlanStops>('plan/stops.json').then(
      (stops) => setStopNames(new Map(stops.map(([id, name]) => [id, name]))),
      () => {},
    );
  }, [data]);

  const mine = new Set([...followed, ...ridden].map(tidy));
  const onlyMine = showMine ?? mine.size > 0;
  const now = Math.floor(Date.now() / 1000);
  const list = sortAlerts(data?.alerts ?? [], mine, now).filter((a) => !onlyMine || concerns(a, mine));

  const toggle = (label: string) => {
    const has = followed.some((f) => tidy(f) === tidy(label));
    const next = has ? followed.filter((f) => tidy(f) !== tidy(label)) : [...followed, label];
    setFollowed(next);
    localStorage.setItem(FOLLOWED, JSON.stringify(next));
  };

  const tags = (alert: Alert) => {
    const labels = labelsOf(alert);
    if (!labels.length) {
      const names = alert.stops.flatMap((s) => stopNames.get(s) ?? []).slice(0, 2);
      return names.length ? <span class="secondary">{names.join(', ')}</span> : null;
    }
    return (
      <span class="keys">
        {labels.slice(0, 5).map((label) => (
          <span class="route-tag">{label}</span>
        ))}
        {labels.length > 5 && <span class="secondary">{tr("and {0} more", labels.length - 5)}</span>}
      </span>
    );
  };

  return (
    <>
      <div class="ways">
        <button type="button" class={onlyMine ? 'on' : ''} aria-pressed={onlyMine} onClick={() => setShowMine(true)}>
          {tr("My routes")}
        </button>
        <button type="button" class={onlyMine ? '' : 'on'} aria-pressed={!onlyMine} onClick={() => setShowMine(false)}>
          {tr("Everything")}
        </button>
      </div>
      {problem && (
        <p class="note">
          {tr("Alerts could not be updated.{0}", data && tr(" Showing what was saved at {0}.", new Date(data.generatedAt * 1000).toLocaleString('en-AU', { timeZone: ZONE })))}
        </p>
      )}
      {!data && !problem && <p class="secondary">{tr("Loading alerts…")}</p>}
      {data && !list.length && (
        <p class="panel">
          {!onlyMine
            ? tr("No alerts right now.")
            : mine.size
              ? tr("No alerts for your routes.")
              : tr("No routes yet. Open Everything and tap Follow on a route, or save a trip.")}
        </p>
      )}
      {list.map((alert) => {
        const active = isNow(alert, now);
        return (
          <article class="panel alert" key={alert.id}>
            <div class="times-line">
              {tags(alert)}
              <span class={active ? 'note' : 'secondary'}>{active ? tr("Now") : tr("From {0}", day(startsAt(alert, now)))}</span>
            </div>
            <h2>{alert.title}</h2>
            <details>
              <summary>{tr("Details")}</summary>
              <p>{paragraphs(alert.text)}</p>
              {alert.url && (
                <p>
                  <a href={alert.url} target="_blank" rel="noopener">
                    {tr("Read on TransLink")}
                  </a>
                </p>
              )}
              <div class="choices">
                {labelsOf(alert).slice(0, 8).map((label) => {
                  const on = followed.some((f) => tidy(f) === tidy(label));
                  return (
                    <button type="button" aria-pressed={on} onClick={() => toggle(label)}>
                      {on ? tr("Following {0}", label) : tr("Follow {0}", label)}
                    </button>
                  );
                })}
              </div>
            </details>
          </article>
        );
      })}
      {followed.length > 0 && (
        <section>
          <p class="secondary">{tr("Following. Tap one to stop.")}</p>
          <div class="choices">
            {followed.map((label) => (
              <button type="button" onClick={() => toggle(label)}>
                {label} ✕
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
