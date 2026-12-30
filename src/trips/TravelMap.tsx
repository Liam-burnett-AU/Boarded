/** Everywhere you have been this year, on one map. */
import { LngLatBounds, type GeoJSONSource, type Map as MapLibre } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';
import { tr } from '../i18n';
import { createMap, near } from '../map/base';
import { load } from '../map/data';
import { MODE_NAMES, newestFirst, type Trip, type TripMode } from './model';
import { tripStore } from './store';
import { placer, tripLine, type Drawn } from './travel';

const COLOURS: Record<TripMode, string> = {
  train: '#c45ab8', bus: '#3f7fe0', tram: '#e8a317', ferry: '#1f9d8f', long: '#f37021',
};

const feature = (d: Drawn, i: number) => ({
  type: 'Feature' as const,
  properties: { i, colour: COLOURS[d.trip.mode] },
  geometry: { type: 'LineString' as const, coordinates: d.line },
});
const ends = (d: Drawn, i: number) =>
  [d.line[0]!, d.line[d.line.length - 1]!].map((coordinates) => ({
    type: 'Feature' as const,
    properties: { i, colour: COLOURS[d.trip.mode] },
    geometry: { type: 'Point' as const, coordinates },
  }));

export default function TravelMap() {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const [trips, setTrips] = useState<Trip[]>();
  const [year, setYear] = useState(() => String(new Date().getFullYear()));
  const [drawn, setDrawn] = useState<Drawn[]>();
  const [chosen, setChosen] = useState<number | null>(null);
  const shown = useRef<Drawn[]>([]);

  useEffect(() => {
    tripStore.all().then((all) => setTrips(newestFirst(all.filter((t) => t.alight))), () => setTrips([]));
    const map = createMap(container.current!);
    if (!map) return;
    mapRef.current = map;
    map.on('style.load', () => {
      const data = { type: 'FeatureCollection' as const, features: [] };
      map.addSource('travel', { type: 'geojson', data });
      map.addLayer({
        id: 'travel-lines',
        type: 'line',
        source: 'travel',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'colour'], 'line-width': 4, 'line-opacity': 0.85 },
      });
      map.addLayer({
        id: 'travel-stops',
        type: 'circle',
        source: 'travel',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 5,
          'circle-color': '#ffffff',
          'circle-stroke-color': ['get', 'colour'],
          'circle-stroke-width': 3,
        },
      });
      setReady(true);
    });
    map.on('click', (e) => {
      const hit = near(map, e.point, ['travel-lines', 'travel-stops']);
      setChosen(hit ? (hit.properties.i as number) : null);
    });
    return () => {
      mapRef.current = null;
      map.remove();
    };
  }, []);

  const mine = (trips ?? []).filter((t) => t.board.time.startsWith(year));
  const years = [...new Set([String(new Date().getFullYear()), ...(trips ?? []).map((t) => t.board.time.slice(0, 4))])]
    .sort()
    .reverse();

  useEffect(() => {
    if (!trips) return;
    let current = true;
    setChosen(null);
    setDrawn(undefined);
    const place = placer(load);
    Promise.all(
      mine.map(async (trip) => {
        const line = await tripLine(trip, load, place).catch(() => null);
        return line && line.length > 1 ? { trip, line } : null;
      }),
    ).then((list) => current && setDrawn(list.filter((d): d is Drawn => d !== null)));
    return () => {
      current = false;
    };
  }, [trips, year]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !drawn) return;
    shown.current = drawn;
    (map.getSource('travel') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: [...drawn.map(feature), ...drawn.flatMap(ends)],
    });
    const bounds = new LngLatBounds();
    for (const d of drawn) for (const point of d.line) bounds.extend(point);
    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 40, maxZoom: 14 });
  }, [ready, drawn]);

  const picked = chosen !== null ? shown.current[chosen]?.trip : undefined;
  const km = Math.round(mine.reduce((sum, t) => sum + t.distanceMetres, 0) / 1000);
  const modes = [...new Set(mine.map((t) => t.mode))];
  const missing = drawn ? mine.length - drawn.length : 0;

  return (
    <>
      {years.length > 1 && (
        <div class="ways" role="group">
          {years.map((y) => (
            <button type="button" class={y === year ? 'on' : ''} aria-pressed={y === year} onClick={() => setYear(y)}>
              {y}
            </button>
          ))}
        </div>
      )}
      <p class="secondary">
        {trips ? tr('{0} trips in {1}, about {2} km.', mine.length, year, km) : tr('Loading your trips…')}
      </p>
      <div ref={container} class="long-map travel-map" role="application" aria-label={tr('Map of your trips')} />
      <ul class="travel-key">
        {modes.map((m) => (
          <li key={m}>
            <span class="swatch" style={{ background: COLOURS[m] }} aria-hidden="true" />
            {tr(MODE_NAMES[m])} ({mine.filter((t) => t.mode === m).length})
          </li>
        ))}
      </ul>
      {picked ? (
        <p class="panel" aria-live="polite">
          <strong>
            {tr(MODE_NAMES[picked.mode])} {picked.routeName}
          </strong>
          <br />
          {picked.board.stopName} → {picked.alight!.stopName}
          <br />
          <span class="secondary">
            {new Date(picked.board.time).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}
          </span>
        </p>
      ) : (
        mine.length > 0 && <p class="secondary">{tr('Tap a line to see that trip.')}</p>
      )}
      {trips && !mine.length && <p class="panel">{tr('No trips recorded in {0} yet.', year)}</p>}
      {missing > 0 && (
        <p class="note">{tr('{0} trips could not be placed, because their stop names were not found.', missing)}</p>
      )}
    </>
  );
}
