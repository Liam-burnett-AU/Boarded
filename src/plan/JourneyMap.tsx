/** The chosen journey on a map, with the next vehicle to board. */
import { LngLatBounds, Marker, type GeoJSONSource, type Map as MapLibre } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';
import { createMap } from '../map/base';
import type { Journey } from './raptor';
import { COLOUR_OF } from './words';

interface Props {
  journey: Journey;
  /** which leg to look at */
  focus: number;
  vehicle: { lat: number; lon: number; label: string } | undefined;
}

export default function JourneyMap({ journey, focus, vehicle }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const map = createMap(container.current!);
    if (!map) return;
    mapRef.current = map;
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
      mapRef.current = null;
      setReady(false);
      map.remove();
    };
  }, [journey]);

  useEffect(() => {
    const source = mapRef.current?.getSource('journey') as GeoJSONSource | undefined;
    if (!ready || !source) return;
    source.setData({
      type: 'FeatureCollection',
      features: journey.legs.flatMap((leg, i) => {
        const points = (leg.kind === 'walk' ? [leg.from, leg.to] : leg.stops).map((p) => [p.lon, p.lat]);
        const line = {
          type: 'Feature' as const,
          properties: { kind: leg.kind, focus: i === focus, colour: leg.kind === 'ride' ? COLOUR_OF[leg.type] : '' },
          geometry: { type: 'LineString' as const, coordinates: points },
        };
        if (leg.kind === 'walk') return [line];
        const ends = [points[0]!, points.at(-1)!].map((coordinates) => ({
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'Point' as const, coordinates },
        }));
        return [line, ...ends];
      }),
    });
  }, [ready, journey, focus]);

  // show the chosen leg, and its vehicle when there is one
  useEffect(() => {
    const map = mapRef.current;
    const leg = journey.legs[focus];
    if (!map || !leg) return;
    const bounds = new LngLatBounds();
    for (const p of leg.kind === 'walk' ? [leg.from, leg.to] : leg.stops) bounds.extend([p.lon, p.lat]);
    if (vehicle) bounds.extend([vehicle.lon, vehicle.lat]);
    map.fitBounds(bounds, { padding: { top: 36, left: 36, right: 36, bottom: 60 }, maxZoom: 15 });
  }, [ready, journey, focus, Boolean(vehicle)]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !vehicle) return;
    const element = document.createElement('div');
    element.className = 'vehicle-pin';
    element.textContent = vehicle.label;
    const marker = new Marker({ element }).setLngLat([vehicle.lon, vehicle.lat]).addTo(map);
    return () => void marker.remove();
  }, [ready, vehicle?.lat, vehicle?.lon, vehicle?.label]);

  return <div ref={container} class="long-map" role="application" aria-label="Map of your journey" />;
}
