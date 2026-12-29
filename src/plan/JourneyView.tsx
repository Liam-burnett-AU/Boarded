import { tr } from '../i18n';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { lazy } from '../lazy';
import { delayText } from '../live/motion';
import { StartTrip } from '../trips/StartTrip';
import { formatClock, localNow } from '../timetable/time';
import { baseName, LONG_DISTANCE } from './data';
import { useLegs, type LegLive } from './live';
import type { MapVehicle } from './JourneyMap';
import { optionsFor } from './options';
import type { Journey, Leg, Network, Stop } from './raptor';
import { minutes, MODE_OF, rideName } from './words';

const JourneyMap = lazy<{
  journey: Journey;
  focus: number;
  vehicles: MapVehicle[];
}>(() => import('./JourneyMap'));

type Ride = Extract<Leg, { kind: 'ride' }>;

/** What to say about where the vehicle is, before you are on it. */
export function whereText(ride: Ride, live: LegLive | null | undefined, now: number | null): string {
  if (ride.type === LONG_DISTANCE) return tr("No live location. Book before you travel.");
  const word = MODE_OF[ride.type] ?? 'vehicle';
  if (now === null) return tr("Timetable times");
  if (!live) return tr("Checking where it is…");
  if (!live.vehicle) return tr("Your {0} is not showing on the map yet", word);
  if (live.away === null) return tr("Your {0} is on its way", word);
  if (live.away > 1) return tr("Your {0} is {1} stops away", word, live.away);
  if (live.away === 1) return tr("Your {0} is 1 stop away", word);
  if (live.away === 0) return tr("Your {0} is arriving at your stop", word);
  // a report that disagrees with the clock by much is not worth repeating
  return now >= ride.start - 120 ? tr("Your {0} has left this stop", word) : tr("Your {0} is on its way", word);
}

interface Props {
  journey: Journey;
  stops: Map<string, Stop>;
  network: Network;
  /** seconds after midnight now, or null when planning another day */
  now: number | null;
}

export function JourneyView({ journey, stops, network, now }: Props) {
  const today = now !== null;
  const options = useMemo(
    () => journey.legs.flatMap((l) => (l.kind === 'ride' ? [optionsFor(network, l)] : [])),
    [journey, network],
  );
  const live = useLegs(journey, stops, options, () => localNow('Australia/Brisbane').seconds, today);
  const rides = journey.legs.filter((l): l is Ride => l.kind === 'ride');
  // the leg you are up to: the first one not finished yet
  const current = Math.max(
    0,
    journey.legs.findIndex((l) => {
      if (l.kind !== 'ride') return false;
      const found = live[rides.indexOf(l)];
      return now === null || l.end + (found?.lateOff ?? found?.late ?? 0) > now;
    }),
  );
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [journey]);
  const focus = picked ?? current;
  const leg = journey.legs[focus];
  // while walking, show what is coming for the ride after it
  const riding = journey.legs.slice(focus).find((l): l is Ride => l.kind === 'ride');
  const running = riding ? (live[rides.indexOf(riding)]?.running ?? []) : [];
  const vehicles: MapVehicle[] = running.map((r) => ({
    id: r.vehicle.id,
    lat: r.vehicle.lat,
    lon: r.vehicle.lon,
    // trains are known by number, ferries by name, buses and trams by route
    label: riding!.type === 2 || riding!.type === 4 ? r.vehicle.label : r.number,
    next: r.next,
    passed: r.passed,
    time: r.vehicle.time,
  }));
  const word = riding ? (MODE_OF[riding.type] ?? 'train') : 'vehicle';
  const plural = word === 'bus' ? 'buses' : word === 'ferry' ? 'ferries' : `${word}s`;

  return (
    <>
      <JourneyMap
        journey={journey}
        focus={focus}
        vehicles={vehicles}
        fallback={<p class="secondary">{tr("Loading the map…")}</p>}
      />
      {today && riding && leg && (
        <p class="secondary">
          {vehicles.length
            ? tr("{0} Others shown are the {1} after it, and faded ones have passed your stop.", vehicles.some((v) => v.next)
                  ? `“Next” is the ${word} you can catch.`
                  : `No ${word} on the map can still be caught.`, plural)
            : riding.type in MODE_OF
              ? tr("No live {0} for this part yet.", plural)
              : ''}
        </p>
      )}
      <ol class="steps">
        {journey.legs.map((l, i) => {
          if (l.kind === 'walk') {
            return (
              <li class="walk">
                {tr("Walk {0} to {1}", minutes(l.end - l.start), i === journey.legs.length - 1 ? l.to.name : baseName(l.to.name))}
              </li>
            );
          }
          const r = rides.indexOf(l);
          const found = live[r];
          const late = found?.late ?? null;
          const next = rides[r + 1];
          // will a delay mean missing the one after?
          const missed =
            next && found && l.end + (found.lateOff ?? late ?? 0) + 30 > next.start + (live[r + 1]?.late ?? 0);
          const count = l.stops.length - 1;
          return (
            <li class={i === focus ? 'here' : ''}>
              <button type="button" aria-pressed={i === focus} onClick={() => setPicked(i)}>
                <strong class="name">{rideName(l)}</strong>
                <span class="secondary">{tr("Towards {0}", baseName(l.towards))}</span>
                <span>
                  <strong>{formatClock(l.start + (late ?? 0))}</strong> {tr(" get on at {0}", l.stops[0]!.name)}
                </span>
                <span>
                  <strong>{formatClock(l.end + (found?.lateOff ?? late ?? 0))}</strong> {tr(" get off at {0}", l.stops.at(-1)!.name)}
                </span>
                <span class="secondary">
                  {count === 1 ? '1 stop' : `${count} stops`}
                  {late !== null && `. ${delayText(late)}`}
                </span>
                <span class="status">{whereText(l, found, now)}</span>
                {missed && <span class="note">{tr("You may miss the next one. Search again nearer the time.")}</span>}
              </button>
              {today && i === focus && (
                <StartTrip
                  service={{
                    mode: l.type === LONG_DISTANCE ? 'long' : (MODE_OF[l.type] ?? 'bus'),
                    routeName: l.type === 2 ? rideName(l).replace(/ train$/, '') : l.number,
                    vehicleLabel: found?.vehicle?.label ?? '',
                    gtfsTripId: l.tripId,
                    routeId: l.routeId,
                    delaySeconds: late ?? 0,
                    from: 0,
                    calls: l.stops.map((s) => ({
                      stopId: s.id,
                      stopName: baseName(s.name),
                      platform: /platform (\w+)$/i.exec(s.name)?.[1] ?? '',
                      at: Date.now() + (s.time - now!) * 1000,
                      lat: s.lat,
                      lon: s.lon,
                    })),
                  }}
                />
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
