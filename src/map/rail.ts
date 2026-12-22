import type { Feature, GeoJsonProperties } from 'geojson';
import type { Map as MapLibre } from 'maplibre-gl';
import type { RailMap } from '../live/types';

let loading: Promise<RailMap> | undefined;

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
  map.addSource('rail', {
    type: 'geojson',
    data: { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: rail.lines } },
  });
  map.addSource('outlines', features(rail.outlines, (ring) => ({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  })));
  map.addSource('stations', features(rail.stations, ([name, lon, lat, end]) => point(lon, lat, { name, end })));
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
    paint: { 'line-color': '#7fa0dc', 'line-width': 3, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 13, 1, 15, 0.25] },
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
    minzoom: 9.5,
    maxzoom: 15,
    paint: { 'circle-radius': 3.5, 'circle-color': '#ffffff', 'circle-stroke-color': '#3d5c93', 'circle-stroke-width': 1.5 },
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
