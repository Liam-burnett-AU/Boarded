/** Every stop of the service you are on, with the vehicle when it reports. */
import { tr } from '../i18n';
import { LngLatBounds, type Map as MapLibre } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Reach, RouteMapFile, Vehicle } from '../live/types';
import { createMap } from '../map/base';
import { estimatePosition } from '../map/estimate';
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
  /** the ride view: keeps your vehicle in the middle, with a button for the whole line */
  ride?: { late: number } | undefined;
}

export default function TripMap({ trip, off, vehicle, ride }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const pins = useRef<ReturnType<typeof glidingPins> | null>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const [whole, setWhole] = useState(false);
  const [now, setNow] = useState(Date.now());
  const hops = useRef<(a: string, b: string) => [number, number][] | undefined>(() => undefined);
  const stops = trip.line ?? [trip.board, ...(trip.calls ?? [])];

  useEffect(() => {
    const map = createMap(container.current!);
    if (!map) return;
    mapRef.current = map;
    pins.current = glidingPins(map);
    if (ride) {
      // it follows you, so a stray touch cannot move it off
      map.dragPan.disable();
      map.scrollZoom.disable();
      map.boxZoom.disable();
      map.doubleClickZoom.disable();
      map.touchZoomRotate.disable();
      map.keyboard.disable();
    }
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
        hops.current = hop!;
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

  // with no live report, the timetable says roughly where you are
  useEffect(() => {
    if (!ride || vehicle) return;
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [Boolean(ride), Boolean(vehicle)]);

  const place = (id: string): [number, number] | undefined => {
    const stop = stops.find((s) => s.stopId === id);
    return stop?.lat ? [stop.lon, stop.lat] : undefined;
  };
  const guess =
    ride && !vehicle
      ? estimatePosition(
          {
            tripId: trip.gtfsTripId,
            headsign: '',
            start: 0,
            end: 0,
            stops: stops.map((s) => s.stopId),
            times: stops.map((s) => Date.parse(s.time) / 1000 + ride.late),
          },
          now / 1000,
          place,
          (a, b) => hops.current(a, b),
        )
      : null;
  const at: [number, number] | null = vehicle ? [vehicle.lon, vehicle.lat] : guess;

  useEffect(() => {
    pins.current?.set(
      at
        ? [{
            id: 'you',
            lon: at[0],
            lat: at[1],
            label: tr("You"),
            look: vehicle ? 'next' : 'next estimated',
            time: vehicle ? vehicle.time : now / 1000,
          }]
        : [],
    );
    if (ride && !whole && at) mapRef.current?.easeTo({ center: at, zoom: 14, duration: 1000 });
  }, [ready, at?.[0], at?.[1], whole]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ride || !whole) return;
    const bounds = new LngLatBounds();
    for (const s of stops) if (s.lat) bounds.extend([s.lon, s.lat]);
    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 30, maxZoom: 15 });
  }, [whole]);

  if (!ride) return <div ref={container} class="long-map" role="application" aria-label={tr("Map of the stops on this service")} />;
  return (
    <div class="ride-map">
      <div ref={container} class="long-map" role="application" aria-label={tr("Where you are on the line")} />
      {!vehicle && <span class="ride-estimate">{tr("Estimated from the timetable")}</span>}
      <button type="button" class="ride-zoom" onClick={() => setWhole(!whole)}>
        {whole ? tr("Follow me") : tr("Whole line")}
      </button>
    </div>
  );
}
