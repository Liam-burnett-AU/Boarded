import { useEffect, useState } from 'preact/hooks';
import { lineName } from '../live/lines';
import { delayText } from '../live/motion';
import type { LiveStop, Vehicle } from '../live/types';
import { formatClock, localNow } from '../timetable/time';
import { StartTrip } from '../trips/StartTrip';
import type { TripMode } from '../trips/model';
import { clockIn } from './clock';
import { loadLiveTrip, loadReach, loadRoute } from './data';
import { scheduledStops, withLive, type StopNames, type TripStop } from './journeys';

interface Props {
  tripId: string;
  routeId: string;
  /** present when the train is on the map right now */
  vehicle: Vehicle | undefined;
  timeZone: string;
  /** changes with every live update, to refresh the times */
  updated: number;
  /** for buses and ferries: how the panel is titled and where stop names come from */
  other?: { title: string; subtitle: string; names: StopNames; mode: TripMode; number: string } | undefined;
}

/** Epoch milliseconds of the service day's start, for a stop time on it. */
function midnight(timeZone: string, time: number): number {
  const seconds = localNow(timeZone).seconds;
  const today = Math.round(Date.now() / 1000 - seconds) * 1000;
  // just after midnight, times past 24 hours belong to yesterday's service
  return time >= 86400 && seconds < 43200 ? today - 86_400_000 : today;
}

/** Every stop on one trip, with live times where TransLink gives them. */
export function TripPanel({ tripId, routeId, vehicle, timeZone, updated, other }: Props) {
  const [stops, setStops] = useState<TripStop[] | null | 'failed'>();
  const [live, setLive] = useState<LiveStop[]>([]);

  useEffect(() => {
    let current = true;
    setStops(undefined);
    const names = other ? Promise.resolve(other.names) : loadReach().then((r) => r.stops);
    Promise.all([loadRoute(routeId), names]).then(
      ([route, found]) => current && setStops(scheduledStops(route, tripId, found)),
      () => current && setStops('failed'),
    );
    return () => {
      current = false;
    };
  }, [tripId, routeId]);

  useEffect(() => {
    const request = new AbortController();
    // without live times the timetable is still shown, labelled as scheduled
    loadLiveTrip(tripId, request.signal).then(
      (r) => setLive(r.stops),
      (error: unknown) => !request.signal.aborted && console.warn(error),
    );
    return () => request.abort();
  }, [tripId, updated]);

  const next = Array.isArray(stops)
    ? stops.findIndex((s) =>
        vehicle?.next ? s.name === vehicle.next.name : s.id === vehicle?.stopId,
      )
    : -1;
  return (
    <>
      <h2>{other ? other.title : vehicle ? `Train ${vehicle.label}` : lineName(routeId)}</h2>
      <p class="secondary">
        {other
          ? other.subtitle
          : vehicle
            ? lineName(routeId, vehicle.beforeCity)
            : 'Not on the map yet. Times are from the timetable.'}
      </p>
      {stops === undefined && <p class="secondary">Loading stops…</p>}
      {stops === 'failed' && <p class="note">The stops could not be loaded. Check your connection.</p>}
      {stops === null && <p class="note">This service is not in the timetable.</p>}
      {Array.isArray(stops) && vehicle && (
        <StartTrip
          service={{
            mode: other?.mode ?? 'train',
            routeName: other ? other.number : lineName(routeId),
            vehicleLabel: vehicle.label,
            gtfsTripId: tripId,
            delaySeconds: vehicle.next?.delay ?? 0,
            from: Math.max(0, next - 1),
            calls: withLive(stops, live, next).map((s) => ({
              stopId: s.id,
              stopName: s.name,
              platform: s.live?.platform || s.platform,
              at: midnight(timeZone, s.time) + s.time * 1000,
            })),
          }}
        />
      )}
      {Array.isArray(stops) && (
        <ol class="stops">
          {withLive(stops, live, next).map((s, i) => {
            const late = (s.live?.delay ?? 0) >= 60;
            return (
              <li class={s.passed ? 'passed' : i === next ? 'here' : ''}>
                <span>
                  <strong>{s.name}</strong>
                  <span class="secondary">
                    {s.passed ? 'Passed' : i === next ? 'Next stop' : ''}
                    {(s.live?.platform || s.platform) && ` Platform ${s.live?.platform || s.platform}`}
                  </span>
                  {!s.passed && s.live?.delay != null && (
                    <span class={late ? 'note' : 'secondary'}>{delayText(s.live.delay)}</span>
                  )}
                </span>
                <strong class="when">
                  {!s.passed && s.live?.time ? clockIn(timeZone, s.live.time) : formatClock(s.expected)}
                </strong>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
