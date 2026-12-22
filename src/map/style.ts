import type { StyleSpecification } from 'maplibre-gl';

/** A quiet dark base map: water and main roads only, so vehicles stand out. */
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
      id: 'roads',
      type: 'line',
      source: 'base',
      'source-layer': 'transportation',
      filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], true, false],
      paint: { 'line-color': '#1f2247', 'line-width': 1.5 },
    },
  ],
};
