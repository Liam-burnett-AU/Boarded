import { tr } from '../i18n/index.ts';
import type { Feature, GeoJsonProperties } from 'geojson';
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibre } from 'maplibre-gl';
import type { RailMap } from '../live/types';
import { localNow } from '../timetable/time';
import { closedRail, type Closures } from './closures';

let loading: Promise<RailMap> | undefined;

const RAIL_OPACITY: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 13, 1, 15, 0.25];

/** Downloaded once and reused each time the map is opened. */
export function loadRail(attempts = 3): Promise<RailMap> {
  loading ??= fetch('./data/seq/rail.json')
    .then((r) => (r.ok ? (r.json() as Promise<RailMap>) : Promise.reject(new Error(`rail.json ${r.status}`))))
    .catch(async (error: unknown) => {
      loading = undefined;
      if (attempts <= 1) throw error;
      await new Promise((done) => setTimeout(done, 2000));
      return loadRail(attempts - 1);
    });
  return loading;
}

const features = <T>(list: T[], build: (item: T) => Feature) => ({
  type: 'geojson' as const,
  data: { type: 'FeatureCollection' as const, features: list.map(build) },
});
const point = (lon: number, lat: number, properties: GeoJsonProperties): Feature => ({
  type: 'Feature',
  properties,
  geometry: { type: 'Point', coordinates: [lon, lat] },
});

/** Lines from far away; outlines, buildings, tracks and platforms up close. */
export function addRail(map: MapLibre, rail: RailMap, below: string) {
  map.addSource('rail', features(rail.lines, ([colour, slot, path]) => ({
    type: 'Feature',
    properties: { colour, slot },
    geometry: { type: 'LineString', coordinates: path },
  })));
  map.addSource('outlines', features(rail.outlines, (ring) => ({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  })));
  map.addSource('stations', features(rail.stations, ([name, lon, lat, end, id]) => point(lon, lat, { name, end, id })));
  map.addSource('platforms', features(rail.platforms, ([number, lon, lat]) => point(lon, lat, { image: `p:${number}` })));

  map.addLayer({
    id: 'outline-fill',
    type: 'fill',
    source: 'outlines',
    minzoom: 13,
    paint: { 'fill-color': '#28265c', 'fill-opacity': 0.55 },
  }, below);
  map.addLayer({
    id: 'rail',
    type: 'line',
    source: 'rail',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    // up close the real tracks take over
    paint: {
      'line-color': ['get', 'colour'],
      'line-width': 3,
      // side by side where lines share track
      'line-offset': ['*', ['get', 'slot'], 3],
      'line-opacity': RAIL_OPACITY,
    },
  }, below);
  map.addSource('reach', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'reach-lines',
    type: 'line',
    source: 'reach',
    filter: ['==', ['geometry-type'], 'LineString'],
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 5 },
  }, below);
  map.addLayer({
    id: 'outline',
    type: 'line',
    source: 'outlines',
    minzoom: 13,
    paint: { 'line-color': '#a9b9dc', 'line-width': 1.5 },
  }, below);
  map.addLayer({
    id: 'station-dots',
    type: 'circle',
    source: 'stations',
    minzoom: 8,
    maxzoom: 15,
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8.5, 2.5, 11, 4], 'circle-color': '#ffffff', 'circle-stroke-color': '#3d5c93', 'circle-stroke-width': 1.5 },
  }, below);
  map.addLayer({
    id: 'reach-stations',
    type: 'circle',
    source: 'reach',
    filter: ['==', ['geometry-type'], 'Point'],
    // the chosen station is larger, so it does not rely on colour alone
    paint: {
      'circle-radius': ['case', ['get', 'chosen'], 9, 5],
      'circle-color': ['case', ['get', 'chosen'], '#3d5c93', '#ffffff'],
      'circle-stroke-color': ['case', ['get', 'chosen'], '#ffffff', '#28265c'],
      'circle-stroke-width': ['case', ['get', 'chosen'], 3, 2],
    },
  }, below);
  const names = (id: string, end: 0 | 1, minzoom: number) =>
    map.addLayer({
      id,
      type: 'symbol',
      source: 'stations',
      minzoom,
      filter: ['==', ['get', 'end'], end],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 12,
        'text-offset': [0, 1.2],
        'text-anchor': 'top',
      },
      paint: { 'text-color': '#a9b9dc', 'text-halo-color': '#0b0c1e', 'text-halo-width': 1.5 },
    }, below);
  // later layers are placed first, so line ends win when names collide
  names('station-names', 0, 11);
  names('end-names', 1, 0);
  map.addLayer({
    id: 'platforms',
    type: 'symbol',
    source: 'platforms',
    minzoom: 15,
    layout: { 'icon-image': ['get', 'image'], 'icon-allow-overlap': true },
  }, below);
}

const RED = '#ff2a2a';

/** Paints what is shut red, striped so it cannot be mistaken for a red line. */
export function showClosures(map: MapLibre, rail: RailMap, shut: Closures) {
  const { tracks, stations } = closedRail(rail, shut, localNow('Australia/Brisbane').date);
  const data = {
    type: 'FeatureCollection' as const,
    features: [
      ...tracks.map((path): Feature => ({
        type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path },
      })),
      ...stations.map(([name, lon, lat, , id]) => point(lon, lat, { id, name, label: tr('✕ {0} closed', name) })),
    ],
  };
  const source = map.getSource('closed') as GeoJSONSource | undefined;
  if (source) return void source.setData(data);
  if (!map.getSource('rail')) return;

  map.addSource('closed', { type: 'geojson', data });
  const lines: ['==', ['geometry-type'], string] = ['==', ['geometry-type'], 'LineString'];
  const points: ['==', ['geometry-type'], string] = ['==', ['geometry-type'], 'Point'];
  map.addLayer({
    id: 'closed-track', type: 'line', source: 'closed', filter: lines,
    paint: { 'line-color': RED, 'line-width': 7 },
  }, 'trains');
  map.addLayer({
    id: 'closed-stripes', type: 'line', source: 'closed', filter: lines,
    paint: { 'line-color': '#0b0c1e', 'line-width': 2.5, 'line-dasharray': [2, 2] },
  }, 'trains');
  map.addLayer({
    id: 'closed-stations', type: 'circle', source: 'closed', filter: points,
    paint: { 'circle-radius': 7, 'circle-color': RED, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 },
  }, 'trains');
  map.addLayer({
    id: 'closed-names', type: 'symbol', source: 'closed', filter: points, minzoom: 11,
    layout: {
      'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 12,
      'text-offset': [0, -1.4], 'text-anchor': 'bottom',
    },
    paint: { 'text-color': '#ff8080', 'text-halo-color': '#0b0c1e', 'text-halo-width': 1.5 },
  }, 'trains');
}

/** Shows where the chosen station's trains go, or clears it. */
export function showReach(
  map: MapLibre,
  rail: RailMap,
  chosen: string | null,
  highlight: { stations: Set<string>; lines: [number, number][][] } | null,
) {
  const source = map.getSource('reach') as GeoJSONSource | undefined;
  if (!source) return;
  const stations = rail.stations.filter((s) => s[4] === chosen || highlight?.stations.has(s[4]));
  source.setData({
    type: 'FeatureCollection',
    features: [
      ...(highlight?.lines ?? []).map((path): Feature => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: path },
      })),
      ...stations.map(([, lon, lat, , id]) => point(lon, lat, { id, chosen: id === chosen })),
    ],
  });
  // fade the other lines so the highlighted ones stand out
  map.setPaintProperty('rail', 'line-opacity', highlight ? 0.25 : RAIL_OPACITY);
}
