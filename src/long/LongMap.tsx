/** Where the long distance trains go. No live positions: there is no feed for them. */
import { tr } from '../i18n';
import { LngLatBounds } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';
import { createMap } from '../map/base';
import { LINES, segments } from './lines';

export default function LongMap({ service }: { service?: string | undefined }) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const map = createMap(container.current!);
    if (!map) {
      setFailed(true);
      return;
    }
    const lines = LINES.filter((l) => !service || l.service === service);
    const bounds = new LngLatBounds();
    for (const line of lines) for (const [, lon, lat] of line.stations) bounds.extend([lon, lat]);
    // extra room below for the map credit, and to the right for names
    map.fitBounds(bounds, { padding: { top: 24, left: 24, right: 48, bottom: 84 }, animate: false });

    map.on('style.load', () => {
      const stations = new Map(
        lines.flatMap((l) =>
          l.stations.map(([name, lon, lat], i) => {
            const end = i === 0 || i === l.stations.length - 1;
            return [name, { name, lon, lat, end }] as const;
          }),
        ),
      );
      map.addSource('lines', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: segments(lines).map((l) => ({
            type: 'Feature',
            properties: { colour: l.colour, slot: service ? 0 : l.slot },
            geometry: { type: 'LineString', coordinates: l.stations.map(([, lon, lat]) => [lon, lat]) },
          })),
        },
      });
      map.addSource('stations', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [...stations.values()].map((s) => ({
            type: 'Feature',
            properties: { name: s.name, order: s.end ? 0 : 1, end: s.end },
            geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
          })),
        },
      });
      map.addLayer({
        id: 'long-lines',
        type: 'line',
        source: 'lines',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'colour'],
          'line-width': 3,
          'line-offset': ['*', ['get', 'slot'], 3],
        },
      });
      map.addLayer({
        id: 'long-stations',
        type: 'circle',
        source: 'stations',
        paint: {
          'circle-radius': ['case', ['get', 'end'], 4.5, 2.5],
          'circle-color': '#ffffff',
          'circle-stroke-color': '#14162f',
          'circle-stroke-width': 1,
        },
      });
      map.addLayer({
        id: 'long-names',
        type: 'symbol',
        source: 'stations',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 12,
          // names move aside, or wait for a closer zoom, instead of overlapping
          'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
          'text-radial-offset': 0.6,
          'symbol-sort-key': ['get', 'order'],
        },
        paint: { 'text-color': '#ffffff', 'text-halo-color': '#0b0c1e', 'text-halo-width': 1.5 },
      });
    });
    return () => map.remove();
  }, [service]);

  return (
    <>
      <div ref={container} class="long-map" role="application" aria-label={tr("Map of long distance train routes")} />
      {failed && <p class="note">{tr("This device cannot draw the map.")}</p>}
    </>
  );
}
