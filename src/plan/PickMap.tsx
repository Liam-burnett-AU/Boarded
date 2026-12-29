/** Choose a spot, such as home, by moving the map under a marker. */
import { tr } from '../i18n';
import type { Map as MapLibre } from 'maplibre-gl';
import { useEffect, useRef } from 'preact/hooks';
import { createMap } from '../map/base';

interface Props {
  start: { lat: number; lon: number } | undefined;
  onPick(spot: { lat: number; lon: number }): void;
}

export default function PickMap({ start, onPick }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);

  useEffect(() => {
    const map = createMap(container.current!);
    if (!map) return;
    mapRef.current = map;
    if (start) map.jumpTo({ center: [start.lon, start.lat], zoom: 15 });
    else {
      map.jumpTo({ center: [153.026, -27.47], zoom: 11 });
      navigator.geolocation?.getCurrentPosition(
        ({ coords }) => mapRef.current === map && map.jumpTo({ center: [coords.longitude, coords.latitude], zoom: 15 }),
        () => {},
        { timeout: 6000, maximumAge: 60_000 },
      );
    }
    return () => {
      mapRef.current = null;
      map.remove();
    };
  }, []);

  return (
    <>
      <div class="pick">
        <div ref={container} class="long-map" role="application" aria-label={tr("Move the map to your spot")} />
        <span class="crosshair" aria-hidden="true">+</span>
      </div>
      <button
        type="button"
        class="wide"
        onClick={() => {
          const c = mapRef.current?.getCenter();
          if (c) onPick({ lat: c.lat, lon: c.lng });
        }}
      >
        {tr("Use this spot")}
      </button>
    </>
  );
}
