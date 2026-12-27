/** Labelled markers that glide, for the journey and on board maps. */
import { Marker, type Map as MapLibre } from 'maplibre-gl';
import { glide, glidePosition, type Glide } from '../live/glide';

export interface Pin {
  id: string;
  lat: number;
  lon: number;
  label: string;
  /** CSS classes */
  look: string;
  /** when the position was reported, in seconds */
  time: number;
}

export function glidingPins(map: MapLibre) {
  const pins = new Map<string, Glide & { marker: Marker }>();
  let frame = 0;
  const tick = () => {
    frame = requestAnimationFrame(tick);
    const now = performance.now();
    for (const pin of pins.values()) {
      if (now - pin.started <= pin.length + 100) pin.marker.setLngLat(glidePosition(pin, now));
    }
  };
  frame = requestAnimationFrame(tick);

  return {
    set(list: Pin[]) {
      const now = performance.now();
      for (const item of list) {
        const old = pins.get(item.id);
        const moved = glide(old, [item.lon, item.lat], item.time, now);
        const marker = old?.marker ?? new Marker({ element: document.createElement('div') }).setLngLat(moved.to).addTo(map);
        const element = marker.getElement();
        element.classList.remove('next', 'passed', 'estimated');
        element.classList.add('vehicle-pin', ...item.look.split(' ').filter(Boolean));
        element.textContent = item.label;
        pins.set(item.id, { ...moved, marker });
      }
      const keep = new Set(list.map((i) => i.id));
      for (const [id, pin] of pins) {
        if (!keep.has(id)) {
          pin.marker.remove();
          pins.delete(id);
        }
      }
    },
    destroy() {
      cancelAnimationFrame(frame);
      for (const pin of pins.values()) pin.marker.remove();
      pins.clear();
    },
  };
}
