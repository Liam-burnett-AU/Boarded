/** The parts every map screen shares. */
import { LngLatBounds, Map as MapLibre, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { platformLabel, trainLabel } from './label';
import { isLight } from '../settings/theme';
import { BASE_STYLE, LIGHT_STYLE } from './style';

setWorkerUrl(workerUrl);

/** Returns null on devices that cannot draw the map. */
export function createMap(container: HTMLElement): MapLibre | null {
  let map: MapLibre;
  try {
    map = new MapLibre({
      container,
      style: isLight() ? LIGHT_STYLE : BASE_STYLE,
      bounds: new LngLatBounds([152.75, -27.75], [153.3, -27.15]),
      attributionControl: { compact: true },
      dragRotate: false,
      maxZoom: 18,
      pitchWithRotate: false,
    });
  } catch (error) {
    console.error(error);
    return null;
  }
  map.touchZoomRotate.disableRotation();
  if (isLight()) map.on('styledata', () => daylightLabels(map));
  const ratio = Math.min(3, window.devicePixelRatio || 1);
  // image names: t:colour:text for a tag, s: for the chosen one, p:number for a platform
  map.setMissingStyleImageResolver((id) => {
    const [kind, ...label] = id.split(':');
    if (map.hasImage(id)) return;
    if (kind === 't' || kind === 's') {
      const [colour, ...text] = label;
      map.addImage(id, trainLabel(text.join(':'), colour!, kind === 's', ratio), { pixelRatio: ratio });
    } else if (kind === 'p') {
      map.addImage(id, platformLabel(label.join(':'), ratio), { pixelRatio: ratio });
    }
  });
  return map;
}

/** A 44px touch target around the finger. */
export function near(map: MapLibre, point: { x: number; y: number }, layers: string[]) {
  return map.queryRenderedFeatures(
    [[point.x - 22, point.y - 22], [point.x + 22, point.y + 22]],
    { layers: layers.filter((id) => map.getLayer(id)) },
  )[0];
}

/** Every map adds its own labels, pale for a dark map: turn them over for a light one. */
function daylightLabels(map: MapLibre) {
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.type !== 'symbol' || layer.paint?.['text-halo-color'] !== '#0b0c1e') continue;
    map.setPaintProperty(layer.id, 'text-color', '#0b0c1e');
    map.setPaintProperty(layer.id, 'text-halo-color', '#ffffff');
  }
}
