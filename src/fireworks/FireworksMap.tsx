/** Where the fireworks are, with the train, tram and bus stops around them. */
import { LngLatBounds, Marker, type GeoJSONSource, type Map as MapLibre } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';
import { tr } from '../i18n';
import type { BusStopCell, RailMap, RouteList, RouteMapFile } from '../live/types';
import { createMap, near } from '../map/base';
import { load } from '../map/data';
import { cellsIn } from '../timetable/cells';
import { fileName } from '../timetable/format';

/** closer than this, bus stops are drawn: further out there are too many */
const BUS_ZOOM = 12.5;
const COLOURS = { train: '#c45ab8', tram: '#e8a317', bus: '#3f7fe0' };

export interface Venue {
  place: string;
  lat: number;
  lon: number;
}

interface Props {
  venues: Venue[];
  onVenue(place: string): void;
}

const stop = (kind: keyof typeof COLOURS, name: string, lon: number, lat: number, routes = '') => ({
  type: 'Feature' as const,
  properties: { kind, name, routes },
  geometry: { type: 'Point' as const, coordinates: [lon, lat] },
});

async function railAndTram() {
  const rail = await load<RailMap>('rail.json');
  const trams = (await load<RouteList>('routelist.json')).filter((r) => r[3] === 0);
  const tramStops = new Map<string, ReturnType<typeof stop>>();
  for (const [id] of trams) {
    const route = await load<RouteMapFile>(`routemap/${fileName(id)}.json`);
    for (const [stopId, [name, lon, lat]] of Object.entries(route.stops)) {
      tramStops.set(stopId, stop('tram', name, lon, lat));
    }
  }
  return [...rail.stations.map(([name, lon, lat]) => stop('train', name, lon, lat)), ...tramStops.values()];
}

export default function FireworksMap({ venues, onVenue }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<{ kind: keyof typeof COLOURS; name: string; routes: string } | null>(null);
  const [zoomedIn, setZoomedIn] = useState(false);

  useEffect(() => {
    const made = createMap(container.current!);
    if (!made) return setFailed(true);
    const map: MapLibre = made;
    mapRef.current = map;
    let gone = false;

    map.on('style.load', () => {
      const empty = { type: 'FeatureCollection' as const, features: [] };
      for (const id of ['bus', 'rail']) {
        map.addSource(id, { type: 'geojson', data: empty });
        map.addLayer({
          id,
          type: 'circle',
          source: id,
          paint: {
            // small enough that the city's many bus stops stay apart, larger when close
            'circle-radius': id === 'bus' ? ['interpolate', ['linear'], ['zoom'], 13, 2.5, 16, 6] : 7,
            'circle-color': ['match', ['get', 'kind'], 'train', COLOURS.train, 'tram', COLOURS.tram, COLOURS.bus],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': id === 'bus' ? 1 : 2,
          },
        });
        map.addLayer({
          id: `${id}-names`,
          type: 'symbol',
          source: id,
          minzoom: id === 'bus' ? 15.5 : 11.5,
          layout: {
            'text-field': ['get', 'name'],
            'text-font': ['Noto Sans Regular'],
            'text-size': 12,
            'text-offset': [0, 1],
            'text-anchor': 'top',
          },
          paint: { 'text-color': '#ffffff', 'text-halo-color': '#0b0c1e', 'text-halo-width': 1.5 },
        });
      }
      railAndTram().then(
        (features) => {
          if (!gone) (map.getSource('rail') as GeoJSONSource).setData({ type: 'FeatureCollection', features });
        },
        (error: unknown) => console.warn('Stations are unavailable', error),
      );
    });

    async function busStops() {
      const source = map.getSource('bus') as GeoJSONSource | undefined;
      if (!source) return;
      const close = map.getZoom() >= BUS_ZOOM;
      setZoomedIn(close);
      if (!close) return source.setData({ type: 'FeatureCollection', features: [] });
      const bounds = map.getBounds();
      const exists = new Set(await load<string[]>('busstops/index.json'));
      const cells = cellsIn(bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth());
      const files = await Promise.all(
        cells.filter((c) => exists.has(c)).map((c) => load<BusStopCell>(`busstops/${c}.json`)),
      );
      if (gone) return;
      source.setData({
        type: 'FeatureCollection',
        features: files
          .flat()
          .filter(([, , lon, lat]) => bounds.contains([lon, lat]))
          .map(([, name, lon, lat, routes]) => stop('bus', name, lon, lat, routes.join(', '))),
      });
    }
    const refresh = () => void busStops().catch((error: unknown) => console.warn('Bus stops are unavailable', error));
    map.on('moveend', refresh);
    map.once('idle', refresh);
    map.on('click', (e) => {
      const hit = near(map, e.point, ['rail', 'bus']);
      setPicked(hit ? (hit.properties as { kind: keyof typeof COLOURS; name: string; routes: string }) : null);
    });
    return () => {
      gone = true;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = venues.map((v) => {
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'firework-pin';
      pin.textContent = `🎆 ${v.place.split(',')[0]}`;
      pin.addEventListener('click', (event) => {
        event.stopPropagation();
        onVenue(v.place);
      });
      return new Marker({ element: pin }).setLngLat([v.lon, v.lat]).addTo(map);
    });
    const bounds = new LngLatBounds();
    for (const v of venues) bounds.extend([v.lon, v.lat]);
    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 60, maxZoom: 14.5, animate: false });
    setPicked(null);
    return () => markers.forEach((m) => m.remove());
  }, [venues.map((v) => v.place).join()]);

  if (failed) return <p class="panel">{tr('This device cannot draw the map.')}</p>;
  return (
    <>
      <div ref={container} class="long-map" role="application" aria-label={tr('Map of the fireworks and stops')} />
      <ul class="travel-key">
        {([['train', 'Train'], ['tram', 'Tram'], ['bus', 'Bus']] as const).map(([kind, label]) => (
          <li key={kind}>
            <span class="swatch" style={{ background: COLOURS[kind] }} aria-hidden="true" />
            {tr(label)}
          </li>
        ))}
      </ul>
      <p class={picked ? 'panel' : 'secondary'} aria-live="polite">
        {picked
          ? `${picked.name}${picked.routes ? ` · ${picked.routes}` : ''}`
          : zoomedIn
            ? tr('Tap a stop to see its name.')
            : tr('Zoom in to see bus stops.')}
      </p>
    </>
  );
}
