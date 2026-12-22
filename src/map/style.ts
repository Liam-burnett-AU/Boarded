import type { StyleSpecification } from 'maplibre-gl';

/** A quiet dark base map: water, roads and every bridge, then buildings and tracks up close. */
export const BASE_STYLE: StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    base: {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
      attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#11132a' } },
    { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', paint: { 'fill-color': '#1c2b52' } },
    {
      id: 'river',
      type: 'line',
      source: 'base',
      'source-layer': 'waterway',
      paint: { 'line-color': '#1c2b52', 'line-width': 2 },
    },
    {
      id: 'buildings',
      type: 'fill',
      source: 'base',
      'source-layer': 'building',
      minzoom: 14,
      paint: { 'fill-color': '#1a1d3c', 'fill-outline-color': '#3d5c93' },
    },
    {
      id: 'tracks',
      type: 'line',
      source: 'base',
      'source-layer': 'transportation',
      minzoom: 13,
      filter: ['match', ['get', 'class'], ['rail', 'transit'], true, false],
      paint: { 'line-color': '#5a6ca8', 'line-width': 1.5 },
    },
    {
      id: 'streets',
      type: 'line',
      source: 'base',
      'source-layer': 'transportation',
      minzoom: 13,
      filter: ['match', ['get', 'class'], ['tertiary', 'minor', 'busway', 'service'], true, false],
      paint: { 'line-color': '#1f2247', 'line-width': 1 },
    },
    {
      // every crossing: road, busway and footbridge, so none goes missing over water
      id: 'bridges',
      type: 'line',
      source: 'base',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: [
        'all',
        ['==', ['get', 'brunnel'], 'bridge'],
        ['match', ['get', 'class'], ['rail', 'transit', 'ferry'], false, true],
      ],
      paint: { 'line-color': '#4a5289', 'line-width': 2.5 },
    },
    {
      id: 'roads',
      type: 'line',
      source: 'base',
      'source-layer': 'transportation',
      filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], true, false],
      paint: { 'line-color': '#1f2247', 'line-width': 1.5 },
    },
  ],
};
