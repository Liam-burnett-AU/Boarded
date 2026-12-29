/** The chosen journey on a map, with the next vehicle to board. */
import { tr } from '../i18n';
import { LngLatBounds, Marker, type GeoJSONSource, type Map as MapLibre } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';
import { createMap } from '../map/base';
import { load } from '../map/data';
import { glidingPins } from '../map/pins';
import { fileName } from '../timetable/format';
import { ridePath } from './path';
import type { Journey } from './raptor';
import { COLOUR_OF } from './words';

interface Props {
  journey: Journey;
  /** which leg to look at */
  focus: number;
  vehicles: MapVehicle[];
}

export interface MapVehicle {
  id: string;
  lat: number;
  lon: number;
  label: string;
  next: boolean;
  passed: boolean;
  time: number;
}

export default function JourneyMap({ journey, focus, vehicles }: Props) {
  /** the track or road of each ride, once loaded */
  const [paths, setPaths] = useState<[number, number][][]>([]);
  const next = vehicles.find((v) => v.next);
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const pins = useRef<ReturnType<typeof glidingPins> | null>(null);

  useEffect(() => {
    const map = createMap(container.current!);
    if (!map) return;
    mapRef.current = map;
    pins.current = glidingPins(map);
    map.on('style.load', () => {
      map.addSource('journey', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'walks',
        type: 'line',
        source: 'journey',
        filter: ['==', ['get', 'kind'], 'walk'],
        // dashes mark walking, so it does not rely on colour
        paint: { 'line-color': '#a9b9dc', 'line-width': 3, 'line-dasharray': [1, 1.5] },
      });
      map.addLayer({
        id: 'rides',
        type: 'line',
        source: 'journey',
        filter: ['==', ['get', 'kind'], 'ride'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'colour'], 'line-width': ['case', ['get', 'focus'], 7, 4] },
      });
      map.addLayer({
        id: 'changes',
        type: 'circle',
        source: 'journey',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-color': '#28265c', 'circle-stroke-width': 2 },
      });
      setReady(true);
    });
    const [origin, end] = [journey.legs[0]!, journey.legs.at(-1)!];
    const ends = [
      origin.kind === 'walk' ? ([origin.from, 'A'] as const) : null,
      end.kind === 'walk' ? ([end.to, 'B'] as const) : null,
    ].flatMap((e) => {
      if (!e) return [];
      const element = document.createElement('div');
      element.className = 'pin';
      element.textContent = e[1];
      return [new Marker({ element }).setLngLat([e[0].lon, e[0].lat]).addTo(map)];
    });
    return () => {
      ends.forEach((m) => m.remove());
      pins.current?.destroy();
      mapRef.current = null;
      setReady(false);
      map.remove();
    };
  }, [journey]);

  useEffect(() => {
    let current = true;
    setPaths([]);
    Promise.all(
      journey.legs.map((leg) =>
        leg.kind === 'ride'
          ? ridePath(leg, load, fileName).catch(() => leg.stops.map((p): [number, number] => [p.lon, p.lat]))
          : Promise.resolve([]),
      ),
    ).then((found) => current && setPaths(found));
    return () => {
      current = false;
    };
  }, [journey]);

  useEffect(() => {
    const source = mapRef.current?.getSource('journey') as GeoJSONSource | undefined;
    if (!ready || !source) return;
    source.setData({
      type: 'FeatureCollection',
      features: journey.legs.flatMap((leg, i) => {
        const stops = (leg.kind === 'walk' ? [leg.from, leg.to] : leg.stops).map((p) => [p.lon, p.lat]);
        // straight from stop to stop until the real path has loaded
        const points = leg.kind === 'ride' && paths[i]?.length ? paths[i]! : stops;
        const line = {
          type: 'Feature' as const,
          properties: { kind: leg.kind, focus: i === focus, colour: leg.kind === 'ride' ? COLOUR_OF[leg.type] : '' },
          geometry: { type: 'LineString' as const, coordinates: points },
        };
        if (leg.kind === 'walk') return [line];
        const ends = [stops[0]!, stops.at(-1)!].map((coordinates) => ({
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'Point' as const, coordinates },
        }));
        return [line, ...ends];
      }),
    });
  }, [ready, journey, focus, paths]);

  // show the chosen leg, and its vehicle when there is one
  useEffect(() => {
    const map = mapRef.current;
    const leg = journey.legs[focus];
    if (!map || !leg) return;
    const bounds = new LngLatBounds();
    for (const p of leg.kind === 'walk' ? [leg.from, leg.to] : leg.stops) bounds.extend([p.lon, p.lat]);
    if (next) bounds.extend([next.lon, next.lat]);
    map.fitBounds(bounds, { padding: { top: 40, left: 48, right: 48, bottom: 90 }, maxZoom: 15 });
  }, [ready, journey, focus, next?.id]);

  useEffect(() => {
    pins.current?.set(
      vehicles.map((v) => ({
        id: v.id,
        lat: v.lat,
        lon: v.lon,
        // the word, size and ring mark the one to catch, not colour alone
        label: v.next ? tr("Next: {0}", v.label) : v.label,
        look: `${v.next ? 'next' : ''} ${v.passed ? 'passed' : ''}`,
        time: v.time,
      })),
    );
  }, [ready, vehicles.map((v) => `${v.id}${v.lat}${v.lon}${v.next}${v.passed}`).join()]);

  return <div ref={container} class="long-map" role="application" aria-label={tr("Map of your journey")} />;
}
