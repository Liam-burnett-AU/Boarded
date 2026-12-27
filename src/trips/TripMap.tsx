/** Every stop of the service you are on, with the vehicle when it reports. */
import { LngLatBounds, type Map as MapLibre } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Reach, RouteMapFile, Vehicle } from '../live/types';
import { createMap } from '../map/base';
import { load } from '../map/data';
import { glidingPins } from '../map/pins';
import { joinHops } from '../plan/path';
import { fileName } from '../timetable/format';
import type { Trip } from './model';

interface Props {
  trip: Trip;
  /** stop ID you are getting off at */
  off: string;
  vehicle: Vehicle | undefined;
}

export default function TripMap({ trip, off, vehicle }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const pins = useRef<ReturnType<typeof glidingPins> | null>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const stops = trip.line ?? [trip.board, ...(trip.calls ?? [])];

  useEffect(() => {
    const map = createMap(container.current!);
    if (!map) return;
    mapRef.current = map;
    pins.current = glidingPins(map);
    const placed = stops.filter((s) => s.lat);
    const bounds = new LngLatBounds();
    for (const s of placed) bounds.extend([s.lon, s.lat]);
    if (placed.length) map.fitBounds(bounds, { padding: { top: 30, left: 30, right: 30, bottom: 80 }, animate: false, maxZoom: 15 });

    map.on('style.load', () => {
      const straight = placed.map((s): [number, number] => [s.lon, s.lat]);
      map.addSource('line', {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: straight } },
      });
      map.addLayer({
        id: 'line',
        type: 'line',
        source: 'line',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#7fa0dc', 'line-width': 4 },
      });
      map.addSource('stops', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: placed.map((s) => ({
            type: 'Feature',
            properties: { name: s.stopName.replace(/,? platform \w+$/i, ''), mine: s.stopId === off },
            geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
          })),
        },
      });
      map.addLayer({
        id: 'stops',
        type: 'circle',
        source: 'stops',
        paint: {
          'circle-radius': ['case', ['get', 'mine'], 9, 5],
          'circle-color': ['case', ['get', 'mine'], '#ffc062', '#ffffff'],
          'circle-stroke-color': '#14162f',
          'circle-stroke-width': 2,
        },
      });
      map.addLayer({
        id: 'stop-names',
        type: 'symbol',
        source: 'stops',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 12,
          'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
          'text-radial-offset': 0.8,
          'symbol-sort-key': ['case', ['get', 'mine'], 0, 1],
        },
        paint: { 'text-color': '#ffffff', 'text-halo-color': '#0b0c1e', 'text-halo-width': 1.5 },
      });
      setReady(true);

      // the real track or road, when it can be had
      const id = trip.routeId;
      if (!id || trip.mode === 'long') return;
      (async () => {
        let hop: (a: string, b: string) => [number, number][] | undefined;
        if (trip.mode === 'train') {
          const reach = await load<Reach>('reach.json');
          hop = (a, b) => reach.hops[`${reach.stops[a]?.[0] ?? a}>${reach.stops[b]?.[0] ?? b}`];
        } else {
          const route = await load<RouteMapFile>(`routemap/${fileName(id)}.json`);
          hop = (a, b) => route.hops[`${a}>${b}`];
        }
        const path = joinHops(placed.map((s) => ({ id: s.stopId, lat: s.lat, lon: s.lon })), hop);
        const source = mapRef.current === map ? map.getSource('line') : undefined;
        (source as import('maplibre-gl').GeoJSONSource | undefined)?.setData({
          type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path },
        });
      })().catch((error: unknown) => console.warn('The route is unavailable', error));
    });

    return () => {
      pins.current?.destroy();
      mapRef.current = null;
      map.remove();
    };
  }, [trip.id]);

  useEffect(() => {
    pins.current?.set(
      vehicle
        ? [{ id: vehicle.id, lat: vehicle.lat, lon: vehicle.lon, label: 'You', look: 'next', time: vehicle.time }]
        : [],
    );
  }, [ready, vehicle?.lat, vehicle?.lon, vehicle?.time]);

  return <div ref={container} class="long-map" role="application" aria-label="Map of the stops on this service" />;
}
