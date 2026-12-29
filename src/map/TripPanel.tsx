import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { lineName } from '../live/lines';
import { delayText } from '../live/motion';
import type { LiveStop, Vehicle } from '../live/types';
import { formatClock } from '../timetable/time';
import { BoardButton } from '../trips/BoardButton';
import type { TripMode } from '../trips/model';
import { clockIn } from './clock';
import { loadLiveTrip, loadReach, loadRoute } from './data';
import { scheduledStops, withLive, type StopNames, type TripStop } from './journeys';
import { useClosures } from './useClosures';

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

/** Every stop on one trip, with live times where TransLink gives them. */
export function TripPanel({ tripId, routeId, vehicle, timeZone, updated, other }: Props) {
  const [stops, setStops] = useState<TripStop[] | null | 'failed'>();
  const [live, setLive] = useState<LiveStop[]>([]);
  const shut = useClosures();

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
      <h2>{other ? other.title : vehicle ? tr("Train {0}", vehicle.label) : lineName(routeId)}</h2>
      <p class="secondary">
        {other
          ? other.subtitle
          : vehicle
            ? lineName(routeId, vehicle.beforeCity)
            : tr("Not on the map yet. Times are from the timetable.")}
      </p>
      {stops === undefined && <p class="secondary">{tr("Loading stops…")}</p>}
      {stops === 'failed' && <p class="note">{tr("The stops could not be loaded. Check your connection.")}</p>}
      {stops === null && <p class="note">{tr("This service is not in the timetable.")}</p>}
      <BoardButton tripId={tripId} routeId={routeId} vehicle={vehicle} />
      {Array.isArray(stops) && (
        <ol class="stops">
          {withLive(stops, live, next).map((s, i) => {
            const late = (s.live?.delay ?? 0) >= 60;
            return (
              <li class={s.passed ? 'passed' : i === next ? 'here' : ''}>
                <span>
                  <strong>{s.name}</strong>
                  {(shut.places.has(s.id) || shut.places.has(s.stationId)) && <span class="shut">{tr("✕ Closed")}</span>}
                  <span class="secondary">
                    {s.passed ? tr("Passed") : i === next ? tr("Next stop") : ''}
                    {(s.live?.platform || s.platform) && tr(" Platform {0}", s.live?.platform || s.platform)}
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
