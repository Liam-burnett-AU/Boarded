import { tr } from '../i18n';
import { LngLatBounds, Marker, type GeoJSONSource, type Map as MapLibre } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';
import { HIDE_AFTER } from '../live/motion';
import type { BusStopCell, Direction, RouteList, RouteMapFile, Vehicle, VehiclesResponse } from '../live/types';
import { cellsIn } from '../timetable/cells';
import { fileName, type RouteFile } from '../timetable/format';
import { createMap, near } from './base';
import { load, loadRoute } from './data';
import type { StopNames } from './journeys';
import { StopPanel } from './StopPanel';
import { TripPanel } from './TripPanel';
import { useClosures } from './useClosures';
import { useEstimates } from './useEstimates';
import { useLive } from './useLive';
import { BoardButton } from '../trips/BoardButton';
import { vehicleLayer, type Look } from './vehicles';

/** closer than this, buses in view are drawn without picking a route */
const NEARBY_ZOOM = 12;
/** closer than this, every bus stop in view is drawn */
const STOPS_ZOOM = 14;

/**
 * Buses are too many to show at once, so they start around the user. Ferries and
 * trams are few, so every one is shown with its routes and stops.
 */
const MODES = {
  bus: { type: 3, noun: tr("Bus"), plural: 'buses', stop: 'stop', colour: '#3f7fe0', nearby: true },
  ferry: { type: 4, noun: tr("Ferry"), plural: 'ferries', stop: 'terminal', colour: '#1f9d8f', nearby: false },
  tram: { type: 0, noun: tr("Tram"), plural: 'trams', stop: 'stop', colour: '#e8a317', nearby: false },
};

/** where each map opens when it does not start around the user */
const HOME: Record<string, { center: [number, number]; zoom: number }> = {
  ferry: { center: [153.035, -27.467], zoom: 12.2 },
  tram: { center: [153.41, -28.0], zoom: 11 },
};

/** ferries are known by their vessel's name, trams by a number */
const title = (mode: keyof typeof MODES, label: string) => (mode === 'ferry' ? label : `${MODES[mode].noun} ${label}`);

interface Chosen {
  id: string;
  map: RouteMapFile;
  file: RouteFile;
}

const tripOf = (file: RouteFile) => new Map(file.trips.map((t) => [t[0], t]));

export default function RouteMap({ mode }: { mode: keyof typeof MODES }) {
  const kind = MODES[mode];
  /** every route's path and stops, for modes small enough to show them all */
  const [network, setNetwork] = useState<RouteMapFile[]>([]);
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const layerRef = useRef<ReturnType<typeof vehicleLayer> | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoomedIn, setZoomedIn] = useState(false);
  const [view, setView] = useState(0);
  const [routes, setRoutes] = useState<RouteList>([]);
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const [wanted, setWanted] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [direction, setDirection] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [stopId, setStopId] = useState<string | null>(null);
  const [showStops, setShowStops] = useState(false);
  /** a stop tapped while no route is picked */
  const [anyStop, setAnyStop] = useState<{ id: string; name: string; served: string[] } | null>(null);
  const stopsHere = useRef(new Map<string, BusStopCell[number]>());
  const [locationNote, setLocationNote] = useState('');

  const { data, problem } = useLive<VehiclesResponse>(
    wanted ? `mode=${mode}&route=${encodeURIComponent(wanted)}` : `mode=${mode}`,
  );

  // replacement buses have no live position, so the timetable stands in
  const estimates = useEstimates(mode === 'bus' ? routes : [], wanted);
  const shown = data && { ...data, vehicles: [...data.vehicles, ...estimates] };
  const shut = useClosures();

  const numbers = useRef(new Map<string, string>());
  numbers.current = new Map(routes.map((r) => [r[0], r[1]]));

  // which way each live bus on the chosen route is going
  const trips = chosen ? tripOf(chosen.file) : undefined;
  const directionOf = (tripId: string) => {
    const trip = trips?.get(tripId);
    return trip ? chosen!.map.patternDirection[chosen!.file.profiles[trip[2]]!.pattern] : undefined;
  };

  const look = useRef<Look>({ image: () => null, chosen: () => false, strength: () => 1 });
  look.current = {
    image: (v) => {
      // ferries are known by the vessel's name, buses by their route number
      const text = kind.nearby ? numbers.current.get(v.routeId) : v.label;
      const map = mapRef.current;
      if (!text || !map) return null;
      // without a route, only the buses around what is on screen
      if (kind.nearby && !wanted && (map.getZoom() < NEARBY_ZOOM || !map.getBounds().contains([v.lon, v.lat]))) {
        return null;
      }
      const guessed = v.id.startsWith('est:');
      return `${v.id === selected ? 's' : 't'}:${guessed ? '#e463a4' : kind.colour}:${guessed ? `~${text}` : text}`;
    },
    chosen: (v) => v.id === selected,
    strength: (v) => {
      const way = directionOf(v.tripId);
      return direction !== null && way !== undefined && way !== direction ? 0.3 : 1;
    },
  };

  useEffect(() => {
    load<RouteList>('routelist.json').then(
      (list) => {
        const mine = list.filter((r) => r[3] === kind.type);
        setRoutes(mine);
        if (kind.nearby) return;
        return Promise.all(mine.map((r) => load<RouteMapFile>(`routemap/${fileName(r[0])}.json`))).then(setNetwork);
      },
      (error: unknown) => console.warn('Routes are unavailable', error),
    );
  }, []);

  useEffect(() => {
    const map = createMap(container.current!);
    if (!map) {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    const layer = vehicleLayer(map, 'buses', look);
    layerRef.current = layer;
    let me: Marker | undefined;

    map.on('style.load', () => {
      const empty = { type: 'FeatureCollection' as const, features: [] };
      map.addSource('network', { type: 'geojson', data: empty });
      map.addLayer({
        id: 'network',
        type: 'line',
        source: 'network',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': kind.colour, 'line-width': 2.5, 'line-opacity': 0.8 },
      });
      map.addSource('route', { type: 'geojson', data: empty });
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['case', ['get', 'closed'], '#ff2a2a', '#7fa0dc'], 'line-width': 5 },
      });
      map.addLayer({
        id: 'route-stops',
        type: 'circle',
        source: 'route',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': ['case', ['get', 'chosen'], 9, ['get', 'closed'], 8, ['get', 'end'], 7, 5],
          'circle-color': ['case', ['get', 'closed'], '#ff2a2a', '#14162f'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': ['case', ['get', 'chosen'], 4, 2.5],
        },
      });
      map.addLayer({
        id: 'route-names',
        type: 'symbol',
        source: 'route',
        minzoom: 13.5,
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 12,
          'text-offset': [0, 1],
          'text-anchor': 'top',
        },
        paint: { 'text-color': '#ffffff', 'text-halo-color': '#0b0c1e', 'text-halo-width': 1.5 },
      });
      map.addSource('all-stops', { type: 'geojson', data: empty });
      map.addLayer({
        id: 'all-stops',
        type: 'circle',
        source: 'all-stops',
        paint: {
          'circle-radius': ['case', ['get', 'chosen'], 9, ['get', 'closed'], 8, 5],
          'circle-color': ['case', ['get', 'closed'], '#ff2a2a', '#14162f'],
          'circle-stroke-color': ['case', ['get', 'closed'], '#ffffff', '#a9b9dc'],
          'circle-stroke-width': ['case', ['get', 'chosen'], 4, 2],
        },
      });
      map.addLayer({
        id: 'all-stop-names',
        type: 'symbol',
        source: 'all-stops',
        minzoom: 16,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 12,
          'text-offset': [0, 1],
          'text-anchor': 'top',
        },
        paint: { 'text-color': '#a9b9dc', 'text-halo-color': '#0b0c1e', 'text-halo-width': 1.5 },
      });
      layer.attach();
      setReady(true);
    });

    map.on('moveend', () => {
      setZoomedIn(map.getZoom() >= NEARBY_ZOOM);
      setView((v) => v + 1);
    });

    map.on('click', ({ point }) => {
      const bus = map.getLayer('buses') ? near(map, point, ['buses']) : undefined;
      const stop = !bus && map.getLayer('route-stops') ? near(map, point, ['route-stops']) : undefined;
      const other = !bus && !stop ? near(map, point, ['all-stops']) : undefined;
      const found = stopsHere.current.get(other?.properties.id as string);
      setAnyStop(found ? { id: found[0], name: found[1], served: found[4] } : null);
      setShowStops(false);
      setPicking(false);
      setSelected((bus?.properties.id as string | undefined) ?? null);
      setStopId((stop?.properties.id as string | undefined) ?? null);
    });

    // the location is only used here, to move the map; it is never sent anywhere
    let gone = false;
    if (!kind.nearby) map.jumpTo(HOME[mode]!);
    navigator.geolocation?.getCurrentPosition(
      ({ coords }) => {
        if (gone) return;
        const here: [number, number] = [coords.longitude, coords.latitude];
        const dot = document.createElement('div');
        dot.className = 'me';
        dot.setAttribute('aria-label', tr("You are here"));
        me = new Marker({ element: dot }).setLngLat(here).addTo(map);
        if (kind.nearby) map.jumpTo({ center: here, zoom: 14.5 });
      },
      () => {
        if (gone || !kind.nearby) return;
        setLocationNote(tr("Location is off, so this shows central Brisbane."));
        map.jumpTo({ center: [153.023, -27.47], zoom: 14 });
      },
      { timeout: 8000, maximumAge: 60_000 },
    );

    return () => {
      gone = true;
      me?.remove();
      layer.destroy();
      layerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    layerRef.current?.set(shown);
  }, [data, estimates]);

  useEffect(() => {
    layerRef.current?.draw();
  }, [selected, direction, chosen, routes, view, wanted]);

  // every route at once, unless one has been picked
  useEffect(() => {
    if (!ready) return;
    const source = mapRef.current?.getSource('network') as GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: (wanted ? [] : network).flatMap((m) =>
        m.directions.map((d) => ({
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'LineString' as const, coordinates: d.path },
        })),
      ),
    });
  }, [ready, network, wanted]);

  useEffect(() => {
    if (!wanted) {
      setChosen(null);
      return;
    }
    let current = true;
    Promise.all([load<RouteMapFile>(`routemap/${fileName(wanted)}.json`), loadRoute(wanted)]).then(
      ([map, file]) => {
        if (!current) return;
        setChosen({ id: wanted, map, file });
        setDirection(map.directions[0]?.id ?? null);
        const bounds = new LngLatBounds();
        for (const d of map.directions) for (const p of d.path) bounds.extend(p);
        mapRef.current?.fitBounds(bounds, { padding: { top: 80, bottom: 30, left: 40, right: 40 } });
      },
      (error: unknown) => console.warn('The route is unavailable', error),
    );
    return () => {
      current = false;
    };
  }, [wanted]);

  // every stop in view, once zoomed in; a picked route shows only its own
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const source = map.getSource('all-stops') as GeoJSONSource | undefined;
    let current = true;
    (async () => {
      let found: BusStopCell = [];
      if (!wanted && !kind.nearby) {
        const all = new Map<string, BusStopCell[number]>();
        network.forEach((m) => {
          for (const [id, [name, lon, lat]] of Object.entries(m.stops)) all.set(id, [id, name, lon, lat, []]);
        });
        found = [...all.values()];
      } else if (!wanted && map.getZoom() >= STOPS_ZOOM) {
        const bounds = map.getBounds();
        const exists = new Set(await load<string[]>('busstops/index.json'));
        const cells = cellsIn(bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth());
        const files = await Promise.all(
          cells.filter((c) => exists.has(c)).map((c) => load<BusStopCell>(`busstops/${c}.json`)),
        );
        found = files.flat().filter(([, , lon, lat]) => bounds.contains([lon, lat]));
      }
      if (!current) return;
      stopsHere.current = new Map(found.map((s) => [s[0], s]));
      source?.setData({
        type: 'FeatureCollection',
        features: found.map(([id, name, lon, lat]) => ({
          type: 'Feature',
          properties: { id, name: shut.places.has(id) ? tr('✕ {0} closed', name) : name, chosen: id === anyStop?.id, closed: shut.places.has(id) },
          geometry: { type: 'Point', coordinates: [lon, lat] },
        })),
      });
    })().catch((error: unknown) => console.warn('Bus stops are unavailable', error));
    return () => {
      current = false;
    };
  }, [ready, view, wanted, anyStop, network, shut]);

  const shownWay: Direction | undefined = chosen?.map.directions.find((d) => d.id === direction);

  useEffect(() => {
    if (!ready) return;
    const source = mapRef.current?.getSource('route') as GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: shownWay
        ? [
            { type: 'Feature', properties: { closed: shut.routes.has(chosen!.id) }, geometry: { type: 'LineString', coordinates: shownWay.path } },
            ...shownWay.stops.map((id, i) => {
              const [name, lon, lat] = chosen!.map.stops[id]!;
              return {
                type: 'Feature' as const,
                properties: {
                  id,
                  name: shut.places.has(id) ? tr('✕ {0} closed', name) : name,
                  chosen: id === stopId,
                  closed: shut.places.has(id),
                  end: i === 0 || i === shownWay.stops.length - 1,
                },
                geometry: { type: 'Point' as const, coordinates: [lon, lat] },
              };
            }),
          ]
        : [],
    });
  }, [ready, shownWay, stopId, shut]);

  const onMap = data?.vehicles.filter((v) => data.generatedAt - v.time <= HIDE_AFTER) ?? [];
  const vehicle: Vehicle | undefined = shown?.vehicles.find((v) => v.id === selected);
  const estimated = vehicle?.id.startsWith('est:') ?? false;
  const number = wanted ? numbers.current.get(wanted) : vehicle && numbers.current.get(vehicle.routeId);
  const timeZone = data?.timeZone ?? 'Australia/Brisbane';

  const pickRoute = (id: string | null) => {
    setWanted(id);
    setPicking(false);
    setSearch('');
    setSelected(null);
    setStopId(null);
    setAnyStop(null);
    setShowStops(false);
  };

  // the selected bus's own route, needed to name its stops
  const [vehicleRoute, setVehicleRoute] = useState<{ id: string; map: RouteMapFile; file: RouteFile }>();
  useEffect(() => {
    const id = vehicle?.routeId;
    if (!id || vehicleRoute?.id === id) return;
    Promise.all([load<RouteMapFile>(`routemap/${fileName(id)}.json`), loadRoute(id)]).then(
      ([map, file]) => setVehicleRoute({ id, map, file }),
      (error: unknown) => console.warn('The route is unavailable', error),
    );
  }, [vehicle?.routeId]);
  const own = vehicle && vehicleRoute?.id === vehicle.routeId ? vehicleRoute : undefined;
  const trip = own && tripOf(own.file).get(vehicle!.tripId);
  const nextName = own?.map.stops[vehicle!.stopId]?.[0];
  const age = data && vehicle ? data.generatedAt - vehicle.time : 0;

  const names: StopNames = Object.fromEntries(
    Object.entries(own?.map.stops ?? {}).map(([id, [name, , , platform]]) => [id, [id, name, platform]]),
  );

  const matches = routes.filter((r) =>
    `${r[1]} ${r[2]}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const tall = picking || showStops || stopId !== null || anyStop !== null;

  return (
    <div class="map-screen">
      <div ref={container} class="map" role="application" aria-label={tr("Map of live {0}", kind.plural)} />
      <div class="chips">
        <a class="chip" href="#/map" aria-label={tr("Back to map choices")}>
          ‹
        </a>
        <span class="chip on showing">{wanted ? tr("Showing {0} only", number ?? '') : kind.nearby ? tr("Buses near you") : tr("All {0}", kind.plural)}</span>
        <button type="button" class="chip change" onClick={() => setPicking(!picking)}>
          {wanted ? tr("Change") : tr("Pick a route")}
        </button>
      </div>
      <div class={`sheet${tall ? ' tall' : ''}`} aria-live={tall ? 'off' : 'polite'}>
        {failed && <p class="note">{tr("This device cannot draw the map.")}</p>}
        {problem && (
          <p class="note">
            {problem}
            {data && tr(" Positions shown may be old.")}
          </p>
        )}
        {picking ? (
          <>
            <label class="secondary" for="route-search">
              {tr("Route number or place")}
            </label>
            <input
              id="route-search"
              type="search"
              autocomplete="off"
              value={search}
              onInput={(e) => setSearch(e.currentTarget.value)}
            />
            {wanted && (
              <button type="button" class="wide" onClick={() => pickRoute(null)}>
                {kind.nearby ? tr("Show buses near me instead") : tr("Show all {0}", kind.plural)}
              </button>
            )}
            {!routes.length && <p class="secondary">{tr("Loading routes…")}</p>}
            <ul class="departures">
              {matches.slice(0, 60).map(([id, short, long]) => (
                <li key={id}>
                  <button type="button" onClick={() => pickRoute(id)}>
                    <strong class="when">{short}</strong>
                    <span>{long}</span>
                    <span aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : showStops && vehicle && own ? (
          <>
            <div class="sheet-tools">
              <button type="button" onClick={() => setShowStops(false)}>
                {tr("‹ Back")}
              </button>
            </div>
            <TripPanel
              tripId={vehicle.tripId}
              routeId={vehicle.routeId}
              vehicle={vehicle}
              timeZone={timeZone}
              updated={data?.generatedAt ?? 0}
              other={{ mode, number: number ?? '', title: kind.nearby ? tr("Bus {0}", number ?? '') : `${kind.noun} ${vehicle.label}`, subtitle: trip ? tr("Towards {0}", trip[4]) : '', names }}
            />
          </>
        ) : vehicle ? (
          <>
            <h2>{kind.nearby ? tr("Bus {0}", number ?? '') : title(mode, vehicle.label)}</h2>
            <p class="secondary">
              {[
                !kind.nearby && tr("Route {0}", number ?? ''),
                trip && tr("Towards {0}", trip[4]),
                kind.nearby && !estimated && tr("Vehicle {0}", vehicle.label),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p>{nextName ? tr("Next: {0}", nextName) : tr("Next stop unknown")}</p>
            {estimated ? (
              <p class="note">
                {tr("Estimated from the timetable. TransLink gives no live position for replacement buses.")}
              </p>
            ) : (
              age > 120 && <p class="note">{tr("Location is {0} min old", Math.round(age / 60))}</p>
            )}
            <BoardButton tripId={vehicle.tripId} routeId={vehicle.routeId} vehicle={vehicle} />
            <button type="button" class="wide quiet" disabled={!own} onClick={() => setShowStops(true)}>
              {tr("See every stop")}
            </button>
            {!wanted && (
              <button type="button" class="wide quiet" onClick={() => pickRoute(vehicle.routeId)}>
                {tr("Show route {0}", number)}
              </button>
            )}
          </>
        ) : stopId && chosen ? (
          <>
            <div class="sheet-tools">
              <button type="button" class="close" onClick={() => setStopId(null)}>
                {tr("Close")}
              </button>
            </div>
            <StopPanel
              stopId={stopId}
              name={chosen.map.stops[stopId]?.[0] ?? tr("Stop")}
              routeId={chosen.id}
              numbers={numbers.current}
              timeZone={timeZone}
            />
          </>
        ) : anyStop ? (
          <>
            <div class="sheet-tools">
              <button type="button" class="close" onClick={() => setAnyStop(null)}>
                {tr("Close")}
              </button>
            </div>
            <StopPanel
              stopId={anyStop.id}
              name={anyStop.name}
              served={anyStop.served}
              numbers={numbers.current}
              timeZone={timeZone}
            />
          </>
        ) : wanted ? (
          <>
            <div class="sheet-head">
              <h2>
                {tr("{0} towards {1}", number, shownWay?.headsign ?? '…')}
              </h2>
              <span class="secondary">
                {data ? (estimates.length ? tr('{0} estimated', estimates.length) : tr('{0} live', onMap.length)) : ''}
              </span>
            </div>
            {chosen && chosen.map.directions.length > 1 && (
              <div class="ways">
                {chosen.map.directions.map((d) => (
                  <button
                    type="button"
                    class={d.id === direction ? 'on' : ''}
                    aria-pressed={d.id === direction}
                    onClick={() => setDirection(d.id)}
                  >
                    {d.headsign}
                  </button>
                ))}
              </div>
            )}
            <p class="secondary">
              {tr("Tap a {0} or a {1}.", mode, kind.stop)}
            </p>
          </>
        ) : (
          <p class="secondary">
            {!data
              ? tr("Loading live {0}…", kind.plural)
              : !kind.nearby
                ? tr("{0} live. Tap a {1} or a {2}.", onMap.length, mode, kind.stop)
                : zoomedIn
                  ? tr("Tap a bus or a stop. Zoom in for more stops. {0}", locationNote)
                  : tr("Zoom in to see buses, or pick a route.")}
          </p>
        )}
      </div>
    </div>
  );
}
