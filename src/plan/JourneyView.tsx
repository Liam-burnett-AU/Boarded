import { useEffect, useState } from 'preact/hooks';
import { lazy } from '../lazy';
import { delayText } from '../live/motion';
import { formatClock } from '../timetable/time';
import { baseName, LONG_DISTANCE } from './data';
import { useLegs, type LegLive } from './live';
import type { Journey, Leg, Stop } from './raptor';
import { minutes, MODE_OF, rideName } from './words';

const JourneyMap = lazy<{
  journey: Journey;
  focus: number;
  vehicle: { lat: number; lon: number; label: string } | undefined;
}>(() => import('./JourneyMap'));

type Ride = Extract<Leg, { kind: 'ride' }>;

/** What to say about where the vehicle is, before you are on it. */
export function whereText(ride: Ride, live: LegLive | null | undefined, now: number | null): string {
  if (ride.type === LONG_DISTANCE) return 'No live location. Book before you travel.';
  const word = MODE_OF[ride.type] ?? 'vehicle';
  if (now === null) return 'Timetable times';
  if (!live) return 'Checking where it is…';
  if (!live.vehicle) return `Your ${word} is not showing on the map yet`;
  if (live.away === null) return `Your ${word} is on its way`;
  if (live.away > 1) return `Your ${word} is ${live.away} stops away`;
  if (live.away === 1) return `Your ${word} is 1 stop away`;
  if (live.away === 0) return `Your ${word} is arriving at your stop`;
  // a report that disagrees with the clock by much is not worth repeating
  return now >= ride.start - 120 ? `Your ${word} has left this stop` : `Your ${word} is on its way`;
}

interface Props {
  journey: Journey;
  stops: Map<string, Stop>;
  /** seconds after midnight now, or null when planning another day */
  now: number | null;
}

export function JourneyView({ journey, stops, now }: Props) {
  const today = now !== null;
  const live = useLegs(journey, stops, today);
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
  const vehicle = leg?.kind === 'ride' ? live[rides.indexOf(leg)]?.vehicle : undefined;

  return (
    <>
      <JourneyMap
        journey={journey}
        focus={focus}
        vehicle={vehicle && { lat: vehicle.lat, lon: vehicle.lon, label: (leg as Ride).type === 2 ? vehicle.label : (leg as Ride).number }}
        fallback={<p class="secondary">Loading the map…</p>}
      />
      <ol class="steps">
        {journey.legs.map((l, i) => {
          if (l.kind === 'walk') {
            return (
              <li class="walk">
                Walk {minutes(l.end - l.start)} to {i === journey.legs.length - 1 ? l.to.name : baseName(l.to.name)}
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
                <span class="secondary">Towards {baseName(l.towards)}</span>
                <span>
                  <strong>{formatClock(l.start + (late ?? 0))}</strong> get on at {l.stops[0]!.name}
                </span>
                <span>
                  <strong>{formatClock(l.end + (found?.lateOff ?? late ?? 0))}</strong> get off at{' '}
                  {l.stops.at(-1)!.name}
                </span>
                <span class="secondary">
                  {count === 1 ? '1 stop' : `${count} stops`}
                  {late !== null && `. ${delayText(late)}`}
                </span>
                <span class="status">{whereText(l, found, now)}</span>
                {missed && <span class="note">You may miss the next one. Search again nearer the time.</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
