/** The live board for one stop, filtered by route. */
import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import type { RouteMapFile } from '../live/types';
import { load } from '../map/data';
import type { StopNames } from '../map/journeys';
import { TripPanel } from '../map/TripPanel';
import { fileName } from '../timetable/format';
import { useClosures } from '../map/useClosures';
import { stopGroups } from './Nearby';
import { RowBody } from './Row';
import { savedStops, storeStops } from './saved';
import type { StopGroup } from './stops';
import { useDepartures, ZONE, type Departure } from './useDepartures';

function Trip({ d }: { d: Departure }) {
  const [names, setNames] = useState<StopNames>();
  useEffect(() => {
    if (!d.mode) return;
    load<RouteMapFile>(`routemap/${fileName(d.routeId)}.json`).then(
      (map) =>
        setNames(
          Object.fromEntries(Object.entries(map.stops).map(([id, [name, , , platform]]) => [id, [id, name, platform]])),
        ),
      () => setNames({}),
    );
  }, [d.routeId]);
  if (d.mode && !names) return <p class="secondary">{tr("Loading stops…")}</p>;
  return (
    <div class="panel">
      <TripPanel
        tripId={d.tripId}
        routeId={d.routeId}
        vehicle={d.vehicle}
        timeZone={ZONE}
        updated={0}
        other={
          d.mode
            ? { title: `${d.badge} to ${d.headsign}`, subtitle: '', names: names!, mode: d.mode, number: d.badge }
            : undefined
        }
      />
    </div>
  );
}

export function StopScreen({ id }: { id: string }) {
  const [group, setGroup] = useState<StopGroup | null>();
  const [filter, setFilter] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [saved, setSaved] = useState(savedStops);
  const shut = useClosures();
  const list = useDepartures(group?.ids ?? [], full ? 30 * 3600 : 6 * 3600, full ? 150 : 30);

  useEffect(() => {
    stopGroups().then(
      (all) => setGroup(all.find((g) => g.ids.some((i) => i.slice(i.indexOf(':') + 1) === id)) ?? null),
      () => setGroup(null),
    );
  }, [id]);

  if (group === undefined) return <p class="secondary">{tr("Loading…")}</p>;
  if (group === null) return <p class="panel">{tr("That stop could not be found.")}</p>;

  const isSaved = group.ids.some((i) => saved.includes(i));
  const routes = Array.isArray(list) ? [...new Set(list.map((d) => d.route))] : [];
  const shown = Array.isArray(list) ? list.filter((d) => !filter || d.route === filter) : [];
  const save = () => {
    const next = isSaved ? saved.filter((i) => !group.ids.includes(i)) : [...saved, group.ids[0]!];
    setSaved(next);
    storeStops(next);
  };

  return (
    <>
      <h2>{group.name}</h2>
      {group.ids.some((i) => shut.places.has(i)) && <p class="shut">{tr("✕ Closed. Check Alerts before you go.")}</p>}
      {routes.length > 1 && (
        <div class="choices" role="group" aria-label={tr("Routes")}>
          {[null, ...routes].map((r) => (
            <button type="button" class={filter === r ? 'picked' : ''} aria-pressed={filter === r} onClick={() => setFilter(r)}>
              {r?.replace(/ line$/, '') ?? tr("All")}
            </button>
          ))}
        </div>
      )}
      <div class="ways">
        <button type="button" aria-pressed={isSaved} onClick={save}>
          {isSaved ? tr("Saved ✓") : tr("Save stop")}
        </button>
        <button type="button" class={full ? 'on' : ''} aria-pressed={full} onClick={() => setFull(!full)}>
          {tr("Full timetable")}
        </button>
      </div>
      {list === undefined && <p class="secondary">{tr("Loading departures…")}</p>}
      {list === 'failed' && <p class="note">{tr("Departures could not be loaded. Check your connection.")}</p>}
      {Array.isArray(list) && !shown.length && <p class="secondary">{tr("Nothing coming up.")}</p>}
      <ul class="board">
        {shown.map((d) => {
          const key = `${d.tripId}:${d.stopId}:${d.serviceDate}`;
          return (
            <li key={key}>
              <button type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
                <RowBody d={d} />
              </button>
              {open === key && <Trip d={d} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}
