import { LngLatBounds, Map as MapLibre, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { lineName } from '../live/lines';
import { between, delayText, HIDE_AFTER, opacityForAge, type Point } from '../live/motion';
import type { RailMap, Vehicle } from '../live/types';
import { trainLabel } from './label';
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

function addRail(map: MapLibre, rail: RailMap) {
  map.addSource('rail', {
    type: 'geojson',
    data: { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: rail.lines } },
  });
  map.addSource('termini', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: rail.termini.map(([name, lon, lat]) => ({
        type: 'Feature',
        properties: { name },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      })),
    },
  });
  map.addLayer(
    { id: 'rail', type: 'line', source: 'rail', paint: { 'line-color': '#7fa0dc', 'line-width': 3 } },
    'trains',
  );
  map.addLayer(
    {
      id: 'termini',
      type: 'symbol',
      source: 'termini',
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-offset': [0, 1.2] },
      paint: { 'text-color': '#a9b9dc', 'text-halo-color': '#0b0c1e', 'text-halo-width': 1.5 },
    },
    'trains',
  );
}

export default function TrainMap() {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const tracks = useRef(new Map<string, Track>());
  const selectedRef = useRef<string | null>(null);
  const draw = useRef<() => void>(() => {});
  const [selected, setSelected] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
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
        map.addImage(id, trainLabel(label.join(':'), kind === 's', ratio), { pixelRatio: ratio });
      }
    });

    draw.current = () => {
      const source = map.getSource('trains') as GeoJSONSource | undefined;
      if (!source) return;
      const now = performance.now();
      source.setData({
        type: 'FeatureCollection',
        features: [...tracks.current.values()].flatMap((track) => {
          const opacity = opacityForAge(track.age + (now - track.received) / 1000);
          if (!opacity) return [];
          const chosen = track.vehicle.id === selectedRef.current;
          return [{
            type: 'Feature' as const,
            properties: {
              id: track.vehicle.id,
              image: `${chosen ? 's' : 't'}:${track.vehicle.label}`,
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
      fetch('./data/seq/rail.json')
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`rail.json ${r.status}`))))
        .then((rail: RailMap) => mapRef.current === map && addRail(map, rail))
        .catch((error: unknown) => console.warn('Train lines are unavailable', error));
    });

    // 44px touch target around the finger
    map.on('click', ({ point }) => {
      if (!map.getLayer('trains')) return;
      const hit = map.queryRenderedFeatures(
        [[point.x - 22, point.y - 22], [point.x + 22, point.y + 22]],
        { layers: ['trains'] },
      )[0];
      setSelected((hit?.properties.id as string | undefined) ?? null);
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

  const vehicle = data?.vehicles.find((v) => v.id === selected);
  const age = data && vehicle ? data.generatedAt - vehicle.time : 0;
  const shown = data?.vehicles.filter((v) => data.generatedAt - v.time <= HIDE_AFTER).length;
  const next = vehicle?.next;

  return (
    <div class="map-screen">
      <div ref={container} class="map" role="application" aria-label="Map of live trains" />
      <div class="chips">
        <a class="chip" href="#/map" aria-label="Back to map choices">‹</a>
        <span class="chip on" aria-current="true">Trains</span>
        {shown !== undefined && <span class="count">{shown} live</span>}
      </div>
      <div class="sheet" aria-live="polite">
        {failed && <p class="note">This device cannot draw the map.</p>}
        {problem && (
          <p class="note">
            {problem}
            {data && ' Positions shown may be old.'}
          </p>
        )}
        {vehicle ? (
          <>
            <div class="sheet-head">
              <div>
                <h2>Train {vehicle.label}</h2>
                <p class="secondary">{lineName(vehicle.routeId)}</p>
              </div>
              {next?.time && (
                <strong class="clock">
                  {new Intl.DateTimeFormat('en-AU', {
                    timeZone: data!.timeZone,
                    hour: 'numeric',
                    minute: '2-digit',
                    hourCycle: 'h23',
                  }).format(next.time * 1000)}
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
          </>
        ) : (
          !problem && <p class="secondary">{data ? 'Tap a train to see where it is going.' : 'Loading live trains…'}</p>
        )}
      </div>
    </div>
  );
}
