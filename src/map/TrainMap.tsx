import { tr } from '../i18n';
import { LngLatBounds, type Map as MapLibre } from 'maplibre-gl';
import { createMap, near } from './base';
import { vehicleLayer, type Look } from './vehicles';
import { useEffect, useRef, useState } from 'preact/hooks';
import { BoardButton } from '../trips/BoardButton';
import { continuesTo, KEY, lineName, routeColours } from '../live/lines';
import { delayText, HIDE_AFTER } from '../live/motion';
import type { RailMap, Vehicle } from '../live/types';
import { addRail, loadRail, showClosures, showReach } from './rail';
import { useClosures } from './useClosures';
import { clockIn } from './clock';
import { StationPanel, type Highlight, type Station } from './StationPanel';
import { TripPanel } from './TripPanel';
import type { BoardEntry } from '../timetable/board';
import { useTrains } from './useLive';

const colourOf = (v: Vehicle) => routeColours(v.routeId)[v.beforeCity ? 'from' : 'to'];

export default function TrainMap() {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const layerRef = useRef<ReturnType<typeof vehicleLayer> | null>(null);
  const selectedRef = useRef<string | null>(null);
  /** while a station is chosen, the trips that call there */
  const servingRef = useRef<Set<string> | null>(null);
  const look = useRef<Look>({
    image: (v) =>
      `${v.id === selectedRef.current ? 's' : 't'}:${colourOf(v)}:${v.label}`,
    chosen: (v) => v.id === selectedRef.current,
    // other trains fade, so the chosen station's routes can be seen
    strength: (v) => (servingRef.current && !servingRef.current.has(v.tripId) ? 0.15 : 1),
  });
  const railRef = useRef<RailMap | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [station, setStation] = useState<Station | null>(null);
  /** the trip whose every stop is being shown */
  const [trip, setTrip] = useState<{ tripId: string; routeId: string } | null>(null);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const [rail, setRail] = useState<RailMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const { data, problem } = useTrains();
  const shut = useClosures();

  useEffect(() => {
    const map = createMap(container.current!);
    if (!map) {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    const layer = vehicleLayer(map, 'trains', look);
    layerRef.current = layer;

    map.on('style.load', () => {
      layer.attach();
      loadRail()
        .then((loaded) => {
          if (mapRef.current !== map) return;
          addRail(map, loaded, 'trains');
          railRef.current = loaded;
          setRail(loaded);
        })
        .catch((error: unknown) => console.warn('Train lines are unavailable', error));
    });

    const nameOf = (id: string) => railRef.current?.stations.find((s) => s[4] === id)?.[0] ?? tr("Station");

    // 44px touch target around the finger; trains win over stations
    map.on('click', ({ point }) => {
      const train = map.getLayer('trains') ? near(map, point, ['trains']) : undefined;
      const stop =
        !train && map.getLayer('station-dots')
          ? near(map, point, ['reach-stations', 'station-dots', 'station-names', 'end-names'])
          : undefined;
      setTrip(null);
      setHighlight(null);
      setSelected((train?.properties.id as string | undefined) ?? null);
      const id = stop?.properties.id as string | undefined;
      setStation(id ? { id, name: (stop!.properties.name as string | undefined) ?? nameOf(id) } : null);
    });

    return () => {
      layer.destroy();
      layerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    layerRef.current?.set(data);
  }, [data]);

  useEffect(() => {
    selectedRef.current = selected;
    layerRef.current?.draw();
  }, [selected]);

  useEffect(() => {
    if (mapRef.current && rail) showClosures(mapRef.current, rail, shut);
  }, [rail, shut]);

  useEffect(() => {
    servingRef.current = highlight?.trips ?? null;
    layerRef.current?.draw();
    if (mapRef.current && rail) showReach(mapRef.current, rail, station?.id ?? null, highlight);
  }, [rail, station, highlight]);

  // bring every highlighted station into view, above the panel
  const reached = (found: Highlight) => {
    setHighlight(found);
    const map = mapRef.current;
    const points = rail?.stations.filter((s) => s[4] === station?.id || found.stations.has(s[4]));
    if (!map || !points?.length) return;
    const bounds = new LngLatBounds();
    for (const [, lon, lat] of points) bounds.extend([lon, lat]);
    map.fitBounds(bounds, { padding: { top: 80, bottom: 80, left: 40, right: 40 }, maxZoom: 13 });
  };

  const goTo = (target: Vehicle) =>
    mapRef.current?.easeTo({
      center: [target.lon, target.lat],
      zoom: Math.max(mapRef.current.getZoom(), 13),
    });

  // a train too stale to be drawn cannot be jumped to
  const onMap = data?.vehicles.filter((v) => data.generatedAt - v.time <= HIDE_AFTER) ?? [];

  const pick = (entry: BoardEntry) => {
    const running = onMap.find((v) => v.tripId === entry.tripId);
    setStation(null);
    setHighlight(null);
    if (running) {
      setSelected(running.id);
      goTo(running);
    } else {
      setSelected(null);
      setTrip({ tripId: entry.tripId, routeId: entry.routeId });
    }
  };

  const close = () => {
    setSelected(null);
    setStation(null);
    setTrip(null);
    setHighlight(null);
  };

  const vehicle = data?.vehicles.find((v) => v.id === selected);
  const age = data && vehicle ? data.generatedAt - vehicle.time : 0;
  const shown = data && onMap.length;
  const next = vehicle?.next;

  return (
    <div class="map-screen">
      <div ref={container} class="map" role="application" aria-label={tr("Map of live trains")} />
      <div class="chips">
        <a class="chip" href="#/map" aria-label={tr("Back to map choices")}>‹</a>
        <span class="chip on" aria-current="true">{tr("Trains")}</span>
        <button type="button" class="chip" aria-expanded={showKey} onClick={() => setShowKey(!showKey)}>
          {tr("Key")}
        </button>
        {shown !== undefined && <span class="count">{tr("{0} live", shown)}</span>}
      </div>
      {showKey && (
        <ul class="key">
          <li>
            <span class="swatch closed" aria-hidden="true" />
            {tr("Closed right now")}
          </li>
          {KEY.map(([colour, lines]) => (
            <li key={colour}>
              <span class="swatch" style={{ background: colour }} aria-hidden="true" />
              {lines}
            </li>
          ))}
        </ul>
      )}
      <div class={`sheet${station || trip ? ' tall' : ''}`} aria-live={station || trip ? 'off' : 'polite'}>
        {(vehicle || station || trip) && (
          <div class="sheet-tools">
            {trip && vehicle && (
              <button type="button" onClick={() => setTrip(null)}>
                {tr("‹ Back")}
              </button>
            )}
            <button type="button" class="close" onClick={close}>
              {tr("Close")}
            </button>
          </div>
        )}
        {failed && <p class="note">{tr("This device cannot draw the map.")}</p>}
        {problem && (
          <p class="note">
            {problem}
            {data && tr(" Positions shown may be old.")}
          </p>
        )}
        {station ? (
          <StationPanel
            station={station}
            timeZone={data?.timeZone ?? 'Australia/Brisbane'}
            vehicles={onMap}
            onReach={reached}
            onPick={pick}
          />
        ) : trip ? (
          <TripPanel
            {...trip}
            vehicle={vehicle}
            timeZone={data?.timeZone ?? 'Australia/Brisbane'}
            updated={data?.generatedAt ?? 0}
          />
        ) : vehicle ? (
          <>
            <div class="sheet-head">
              <div>
                <h2>{tr("Train {0}", vehicle.label)}</h2>
                <p class="secondary">
                  <span class="swatch" style={{ background: colourOf(vehicle) }} aria-hidden="true" />
                  {lineName(vehicle.routeId, vehicle.beforeCity)}
                  {continuesTo(vehicle.routeId, Boolean(vehicle.beforeCity)) &&
                    tr(", continues to {0}", continuesTo(vehicle.routeId, true))}
                </p>
              </div>
              {next?.time && (
                <strong class="clock">
                  {clockIn(data!.timeZone, next.time)}
                </strong>
              )}
            </div>
            <p>
              {next ? tr("Next: {0}{1}", next.name, next.platform && `, platform ${next.platform}`) : tr("Next stop unknown")}
            </p>
            <p class={next?.delay && next.delay >= 60 ? 'note' : 'secondary'}>
              {delayText(next?.delay ?? null)}
              {age > 120 && tr(". Location is {0} min old", Math.round(age / 60))}
            </p>
            <BoardButton tripId={vehicle.tripId} routeId={vehicle.routeId} vehicle={vehicle} />
            <button type="button" class="wide quiet" onClick={() => setTrip(vehicle)}>
              {tr("See every stop")}
            </button>
          </>
        ) : (
          !problem && (
            <p class="secondary">
              {data ? tr("Tap a train or a station.") : tr("Loading live trains…")}
            </p>
          )
        )}
      </div>
    </div>
  );
}
