/** Draws live vehicles as one map layer, sliding them between reports. */
import type { GeoJSONSource, Map as MapLibre } from 'maplibre-gl';
import { glide, glidePosition, type Glide } from '../live/glide';
import { opacityForAge, type Point } from '../live/motion';
import type { Vehicle, VehiclesResponse } from '../live/types';

interface Track extends Glide {
  vehicle: Vehicle;
  /** age in seconds when it arrived, by the server's clock */
  age: number;
  received: number;
}

export interface Look {
  /** image name, or null to leave the vehicle off the map */
  image(vehicle: Vehicle): string | null;
  chosen(vehicle: Vehicle): boolean;
  /** 1 normally, lower to fade */
  strength(vehicle: Vehicle): number;
}

export function vehicleLayer(map: MapLibre, id: string, look: { current: Look }) {
  let tracks = new Map<string, Track>();

  function draw() {
    const source = map.getSource(id) as GeoJSONSource | undefined;
    if (!source) return;
    const now = performance.now();
    source.setData({
      type: 'FeatureCollection',
      features: [...tracks.values()].flatMap((track) => {
        const age = opacityForAge(track.age + (now - track.received) / 1000);
        const image = age ? look.current.image(track.vehicle) : null;
        if (!image) return [];
        return [{
          type: 'Feature' as const,
          properties: {
            id: track.vehicle.id,
            image,
            opacity: age * look.current.strength(track.vehicle),
            order: look.current.chosen(track.vehicle) ? 1 : 0,
          },
          geometry: { type: 'Point' as const, coordinates: glidePosition(track, now) },
        }];
      }),
    });
  }

  let frame = 0;
  let last = 0;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (now - last < 50) return;
    last = now;
    if ([...tracks.values()].some((t) => now - t.started < t.length + 100)) draw();
  };
  frame = requestAnimationFrame(tick);
  // ageing: fade and hide even when nothing moves
  const ageing = window.setInterval(draw, 5000);

  return {
    draw,
    /** call once the map style has loaded */
    attach() {
      map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id,
        type: 'symbol',
        source: id,
        layout: {
          'icon-image': ['get', 'image'],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'order'],
        },
        paint: { 'icon-opacity': ['get', 'opacity'] },
      });
      draw();
    },
    set(data: VehiclesResponse | null) {
      const now = performance.now();
      const next = new Map<string, Track>();
      for (const vehicle of data?.vehicles ?? []) {
        const old = tracks.get(vehicle.id);
        const to: Point = [vehicle.lon, vehicle.lat];
        const moved = glide(old, to, vehicle.time, now);
        // an out of date answer keeps what is already known
        next.set(vehicle.id, old && moved === old ? old : {
          ...moved,
          vehicle,
          age: data!.generatedAt - vehicle.time,
          received: now,
        });
      }
      tracks = next;
      draw();
    },
    destroy() {
      cancelAnimationFrame(frame);
      window.clearInterval(ageing);
    },
  };
}
