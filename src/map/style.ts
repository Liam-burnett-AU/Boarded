import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl';

const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:latin'], ['get', 'name']];

/** A quiet dark base map: water, roads and every bridge, place and street names, then buildings up close. */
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
    // names come last, so they sit above the roads; vehicles and routes are added later
    {
      id: 'street-names',
      type: 'symbol',
      source: 'base',
      'source-layer': 'transportation_name',
      minzoom: 13,
      layout: {
        'symbol-placement': 'line',
        'text-field': NAME,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 17, 13],
      },
      paint: { 'text-color': '#8f9cc4', 'text-halo-color': '#0b0c1e', 'text-halo-width': 1.5 },
    },
    {
      id: 'suburb-names',
      type: 'symbol',
      source: 'base',
      'source-layer': 'place',
      minzoom: 10,
      filter: ['match', ['get', 'class'], ['suburb', 'village', 'neighbourhood', 'quarter'], true, false],
      layout: {
        'text-field': NAME,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10, 10, 15, 14],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.08,
      },
      paint: { 'text-color': '#a9b9dc', 'text-halo-color': '#0b0c1e', 'text-halo-width': 1.5 },
    },
    {
      id: 'city-names',
      type: 'symbol',
      source: 'base',
      'source-layer': 'place',
      filter: ['match', ['get', 'class'], ['city', 'town'], true, false],
      layout: {
        'text-field': NAME,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['case', ['==', ['get', 'class'], 'city'], 16, 13],
      },
      paint: { 'text-color': '#ffffff', 'text-halo-color': '#0b0c1e', 'text-halo-width': 2 },
    },
  ],
};

/** The same map in daylight colours. */
const DAY: Record<string, string> = {
  '#0b0c1e': '#ffffff',
  '#11132a': '#eef0f6',
  '#1a1d3c': '#dde0ec',
  '#1c2b52': '#b9d5f2',
  '#1f2247': '#ffffff',
  '#3d5c93': '#b4bbd4',
  '#4a5289': '#c3c8dc',
  '#5a6ca8': '#8b94b8',
  '#8f9cc4': '#4d587c',
  '#a9b9dc': '#3b4a70',
  '#ffffff': '#0b0c1e',
};

export const LIGHT_STYLE = JSON.parse(
  JSON.stringify(BASE_STYLE).replace(/#[0-9a-f]{6}/g, (colour) => DAY[colour] ?? colour),
) as StyleSpecification;
