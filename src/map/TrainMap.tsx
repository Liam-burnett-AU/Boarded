import { LngLatBounds, Map as MapLibre, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { KEY, lineName, routeColours } from '../live/lines';
import { between, delayText, HIDE_AFTER, opacityForAge, type Point } from '../live/motion';
import type { RailMap, Vehicle } from '../live/types';
import { platformLabel, trainLabel } from './label';
import { addRail, loadRail, showReach } from './rail';
import { clockIn } from './clock';
import { StationPanel, type Highlight, type Station } from './StationPanel';
import { TripPanel } from './TripPanel';
import type { BoardEntry } from '../timetable/board';
import { BASE_STYLE } from './style';
import { useTrains } from './useTrains';

setWorkerUrl(workerUrl);

const SLIDE_MS = 8000;
const EMPTY = { type: 'FeatureCollection' as const, features: [] };

interface Track {
  vehicle: Vehicle;
  from: Point;
  to: Point;
  started: number;
  /** age in seconds when it arrived, by the server's clock */
  age: number;
  received: number;
}

export default function TrainMap() {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const tracks = useRef(new Map<string, Track>());
  const selectedRef = useRef<string | null>(null);
  /** while a station is chosen, the trips that call there */
  const servingRef = useRef<Set<string> | null>(null);
  const draw = useRef<() => void>(() => {});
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

  useEffect(() => {
    let map: MapLibre;
    try {
      map = new MapLibre({
        container: container.current!,
        style: BASE_STYLE,
        bounds: new LngLatBounds([152.75, -27.75], [153.3, -27.15]),
        attributionControl: { compact: true },
        dragRotate: false,
        maxZoom: 18,
        pitchWithRotate: false,
      });
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    map.setMissingStyleImageResolver((id) => {
      const [kind, ...label] = id.split(':');
      if ((kind === 't' || kind === 's') && !map.hasImage(id)) {
        const [colour, ...text] = label;
        map.addImage(id, trainLabel(text.join(':'), colour!, kind === 's', ratio), { pixelRatio: ratio });
      } else if (kind === 'p' && !map.hasImage(id)) {
        map.addImage(id, platformLabel(label.join(':'), ratio), { pixelRatio: ratio });
      }
    });

    draw.current = () => {
      const source = map.getSource('trains') as GeoJSONSource | undefined;
      if (!source) return;
      const now = performance.now();
      source.setData({
        type: 'FeatureCollection',
        features: [...tracks.current.values()].flatMap((track) => {
          let opacity = opacityForAge(track.age + (now - track.received) / 1000);
          if (!opacity) return [];
          // other trains fade, so the chosen station's routes can be seen
          if (servingRef.current && !servingRef.current.has(track.vehicle.tripId)) opacity *= 0.15;
          const chosen = track.vehicle.id === selectedRef.current;
          return [{
            type: 'Feature' as const,
            properties: {
              id: track.vehicle.id,
              image: `${chosen ? 's' : 't'}:${routeColours(track.vehicle.routeId).to}:${track.vehicle.label}`,
              opacity,
              order: chosen ? 1 : 0,
            },
            geometry: {
              type: 'Point' as const,
              coordinates: between(track.from, track.to, (now - track.started) / SLIDE_MS),
            },
          }];
        }),
      });
    };

    map.on('style.load', () => {
      map.addSource('trains', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'trains',
        type: 'symbol',
        source: 'trains',
        layout: {
          'icon-image': ['get', 'image'],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'order'],
        },
        paint: { 'icon-opacity': ['get', 'opacity'] },
      });
      draw.current();
      loadRail()
        .then((loaded) => {
          if (mapRef.current !== map) return;
          addRail(map, loaded, 'trains');
          railRef.current = loaded;
          setRail(loaded);
        })
        .catch((error: unknown) => console.warn('Train lines are unavailable', error));
    });

    const nameOf = (id: string) => railRef.current?.stations.find((s) => s[4] === id)?.[0] ?? 'Station';

    // 44px touch target around the finger; trains win over stations
    map.on('click', ({ point }) => {
      const near = (layers: string[]) =>
        map.queryRenderedFeatures(
          [[point.x - 22, point.y - 22], [point.x + 22, point.y + 22]],
          { layers: layers.filter((id) => map.getLayer(id)) },
        )[0];
      const train = map.getLayer('trains') ? near(['trains']) : undefined;
      const stop =
        !train && map.getLayer('station-dots')
          ? near(['reach-stations', 'station-dots', 'station-names', 'end-names'])
          : undefined;
      setTrip(null);
      setHighlight(null);
      setSelected((train?.properties.id as string | undefined) ?? null);
      const id = stop?.properties.id as string | undefined;
      setStation(id ? { id, name: (stop!.properties.name as string | undefined) ?? nameOf(id) } : null);
    });

    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < 50) return;
      last = now;
      const moving = [...tracks.current.values()].some((t) => now - t.started < SLIDE_MS + 100);
      if (moving) draw.current();
    };
    frame = requestAnimationFrame(tick);
    // ageing: fade and hide even when nothing moves
    const ageing = window.setInterval(() => draw.current(), 5000);

    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(ageing);
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    const now = performance.now();
    const next = new Map<string, Track>();
    for (const vehicle of data.vehicles) {
      const old = tracks.current.get(vehicle.id);
      const to: Point = [vehicle.lon, vehicle.lat];
      next.set(vehicle.id, {
        vehicle,
        from: old ? between(old.from, old.to, (now - old.started) / SLIDE_MS) : to,
        to,
        started: now,
        age: data.generatedAt - vehicle.time,
        received: now,
      });
    }
    tracks.current = next;
    draw.current();
  }, [data]);

  useEffect(() => {
    selectedRef.current = selected;
    draw.current();
  }, [selected]);

  useEffect(() => {
    servingRef.current = highlight?.trips ?? null;
    draw.current();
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
      <div ref={container} class="map" role="application" aria-label="Map of live trains" />
      <div class="chips">
        <a class="chip" href="#/map" aria-label="Back to map choices">‹</a>
        <span class="chip on" aria-current="true">Trains</span>
        <button type="button" class="chip" aria-expanded={showKey} onClick={() => setShowKey(!showKey)}>
          Key
        </button>
        {shown !== undefined && <span class="count">{shown} live</span>}
      </div>
      {showKey && (
        <ul class="key">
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
                ‹ Back
              </button>
            )}
            <button type="button" class="close" onClick={close}>
              Close
            </button>
          </div>
        )}
        {failed && <p class="note">This device cannot draw the map.</p>}
        {problem && (
          <p class="note">
            {problem}
            {data && ' Positions shown may be old.'}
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
                <h2>Train {vehicle.label}</h2>
                <p class="secondary">
                  <span class="swatch" style={{ background: routeColours(vehicle.routeId).to }} aria-hidden="true" />
                  {lineName(vehicle.routeId)}
                </p>
              </div>
              {next?.time && (
                <strong class="clock">
                  {clockIn(data!.timeZone, next.time)}
                </strong>
              )}
            </div>
            <p>
              {next ? `Next: ${next.name}${next.platform && `, platform ${next.platform}`}` : 'Next stop unknown'}
            </p>
            <p class={next?.delay && next.delay >= 60 ? 'note' : 'secondary'}>
              {delayText(next?.delay ?? null)}
              {age > 120 && `. Location is ${Math.round(age / 60)} min old`}
            </p>
            <button type="button" class="wide" onClick={() => setTrip(vehicle)}>
              See every stop
            </button>
          </>
        ) : (
          !problem && (
            <p class="secondary">
              {data ? 'Tap a train or a station.' : 'Loading live trains…'}
            </p>
          )
        )}
      </div>
    </div>
  );
}
