import { useEffect, useState } from 'preact/hooks';
import { load } from '../map/data';
import { myLocation } from '../plan/PlacePicker';
import { walkSeconds, type Place } from '../plan/raptor';
import type { PlanStops } from '../timetable/planfile';
import { localNow } from '../timetable/time';
import type { Trip } from '../trips/model';
import { tripStore } from '../trips/store';
import { journeyName, RUN, savedJourneys } from '../plan/saved';
import { HomeAlerts } from './HomeAlerts';
import { RidePrompt } from './RidePrompt';
import { RowBody, When } from './Row';
import { savedStops, usualTrip, type Usual } from './saved';
import { closest, groupStops, type StopGroup } from './stops';
import { useDepartures, ZONE } from './useDepartures';

const ASKED = 'boarded:nearby';
let grouped: StopGroup[] | undefined;

export async function stopGroups(): Promise<StopGroup[]> {
  grouped ??= groupStops(await load<PlanStops>('plan/stops.json'));
  return grouped;
}

export const stopLink = (group: StopGroup) => `#/stop/${group.ids[0]!.slice(group.ids[0]!.indexOf(':') + 1)}`;

function StopCard({ group, here }: { group: StopGroup; here: Place | null }) {
  const list = useDepartures(group.ids, 6 * 3600, 3);
  return (
    <section class="stop-card">
      <a class="stop-head" href={stopLink(group)}>
        <strong>{group.name}</strong>
        <span class="secondary">
          {here ? `${Math.max(1, Math.round(walkSeconds(here, group) / 60))} min walk ` : ''}
          <span aria-hidden="true">›</span>
        </span>
      </a>
      {list === undefined && <p class="secondary">Loading…</p>}
      {list === 'failed' && <p class="note">Departures could not be loaded.</p>}
      {Array.isArray(list) && !list.length && <p class="secondary">Nothing in the next 6 hours.</p>}
      {Array.isArray(list) && (
        <ul class="board">
          {list.map((d) => (
            <li key={`${d.tripId}:${d.stopId}`}>
              <a href={stopLink(group)}>
                <RowBody d={d} />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function UsualCard({ usual, groups }: { usual: Usual; groups: StopGroup[] }) {
  const group = groups.find((g) => g.ids.includes(usual.fromId));
  const list = useDepartures(group?.ids ?? [usual.fromId], 6 * 3600, 40);
  const mine = Array.isArray(list)
    ? list.filter((d) => d.route.replace(/ line$/, '') === usual.route.replace(/ line$/, ''))
    : [];
  const [next, ...after] = mine;
  if (!group || !next) return null;
  return (
    <a class="usual" href={stopLink(group)}>
      <span class="secondary">Your usual, from {usual.fromName}</span>
      <span class="usual-main">
        <span class="where">
          <strong class="badge light">{next.badge}</strong>
          <strong>{next.headsign.replace(/ station$/i, '')}</strong>
        </span>
        <span class="usual-when">
          <When d={next} />
        </span>
      </span>
      {after.length > 0 && (
        <span class="secondary">
          Then{' '}
          {after
            .slice(0, 2)
            .map((d) => Math.max(0, Math.round((d.expected - localNow(ZONE).seconds) / 60)))
            .join(' and ')}{' '}
          min
        </span>
      )}
    </a>
  );
}

export function Nearby() {
  const [here, setHere] = useState<Place | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState('');
  const [groups, setGroups] = useState<StopGroup[]>();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [saved] = useState(savedStops);

  const find = () => {
    setAsking(true);
    setProblem('');
    myLocation().then(
      (place) => {
        localStorage.setItem(ASKED, 'yes');
        setHere(place);
        setAsking(false);
      },
      () => {
        setAsking(false);
        setProblem('Your location is not available. You can still save stops from the Search tab or a stop page.');
      },
    );
  };

  useEffect(() => {
    stopGroups().then(setGroups, () => setProblem('Stops could not be loaded. Check your connection.'));
    tripStore.all().then(setTrips, () => {});
    // ask for the location only once the person has chosen to
    if (localStorage.getItem(ASKED)) find();
  }, []);

  const usual = usualTrip(trips);
  const active = trips.find((t) => !t.alight);
  const kept = groups ? saved.flatMap((id) => groups.find((g) => g.ids.includes(id)) ?? []) : [];
  const near = groups && here ? closest(groups, here).filter((g) => !kept.includes(g)) : [];

  return (
    <>
      {active && (
        <a class="row current" href="#/trips/onboard">
          <span>
            <strong>You are on a trip</strong>
            <span class="secondary">From {active.board.stopName}</span>
          </span>
          <span aria-hidden="true">›</span>
        </a>
      )}
      {!active && <RidePrompt />}
      {savedJourneys()
        .filter((j) => j.commute)
        .map((j) => (
          <a
            class="row commute"
            href="#/search"
            key={journeyName(j)}
            onClick={() => sessionStorage.setItem(RUN, journeyName(j))}
          >
            <span>
              <span class="secondary">Commute</span>
              <strong>{journeyName(j)}</strong>
            </span>
            <span aria-hidden="true">›</span>
          </a>
        ))}
      {/* every platform of a saved stop counts */}
      <HomeAlerts trips={trips} stopIds={kept.flatMap((g) => g.ids)} />
      {usual && groups && <UsualCard usual={usual} groups={groups} />}
      {kept.map((g) => (
        <StopCard key={g.ids[0]} group={g} here={here} />
      ))}
      {!here && (
        <button type="button" class="wide" disabled={asking} onClick={find}>
          {asking ? 'Finding you…' : 'Show stops near me'}
        </button>
      )}
      {!here && <p class="secondary">Your location is used on this phone only.</p>}
      {problem && <p class="note">{problem}</p>}
      {here && !groups && !problem && <p class="secondary">Loading stops…</p>}
      {here && groups && !near.length && !kept.length && (
        <p class="panel">No stops within 3 km of you. Save one from the Search tab, or try the Map.</p>
      )}
      {near.map((g) => (
        <StopCard key={g.ids[0]} group={g} here={here} />
      ))}
    </>
  );
}
