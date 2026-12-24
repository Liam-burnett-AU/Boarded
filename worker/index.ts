import type { AlertsResponse, LiveIndex, TripResponse, UpdatesResponse, VehiclesResponse } from '../src/live/types.ts';
import { counts, currentAlerts, trains, tripStops, vehiclesOf, type RouteMode } from './live.ts';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}
interface Context {
  waitUntil(promise: Promise<unknown>): void;
}

// each data source gets an entry here; a second region adds its own
const FEEDS: Record<string, string> = {
  seq: 'https://gtfsrt.api.translink.com.au/api/realtime/SEQ',
};
const CACHE_SECONDS = 10;

function json(body: unknown, status = 200, maxAge = 0): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store' },
  });
}

async function feed(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { cf: { cacheTtl: CACHE_SECONDS } } as RequestInit);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

const now = () => Math.floor(Date.now() / 1000);

async function trip(index: LiveIndex, source: string, tripId: string): Promise<TripResponse> {
  const found = tripStops(index, [tripId], await feed(`${source}/TripUpdates`));
  return { generatedAt: now(), stops: found[tripId]! };
}

async function updates(index: LiveIndex, source: string, tripIds: string[]): Promise<UpdatesResponse> {
  return { generatedAt: now(), trips: tripStops(index, tripIds, await feed(`${source}/TripUpdates`)) };
}

async function vehicles(index: LiveIndex, source: string): Promise<VehiclesResponse> {
  const [positions, updates] = await Promise.all([
    feed(`${source}/VehiclePositions`),
    // without delays the trains can still be shown where they are
    feed(`${source}/TripUpdates`).catch((error: unknown) => {
      console.warn(error);
      return null;
    }),
  ]);
  return { generatedAt: now(), timeZone: index.timeZone, vehicles: trains(index, positions, updates) };
}

/** Alerts need no timetable, and change rarely, so they are cached longer. */
async function alerts(url: URL, region: string, ctx: Context): Promise<Response> {
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(`${url.origin}${url.pathname}`);
  const cached = await cache.match(key);
  if (cached) return cached;
  try {
    const list = currentAlerts(region, await feed(`${FEEDS[region]}/Alerts`), now());
    const body: AlertsResponse = { generatedAt: now(), alerts: list };
    const response = json(body, 200, 60);
    ctx.waitUntil(cache.put(key, response.clone()));
    return response;
  } catch (error) {
    console.error(error);
    return json({ error: 'feed-unavailable' }, 502);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const url = new URL(request.url);
    const alertsFor = /^\/api\/([a-z]+)\/alerts$/.exec(url.pathname)?.[1];
    if (alertsFor && Object.hasOwn(FEEDS, alertsFor)) return alerts(url, alertsFor, ctx);
    const match = /^\/api\/([a-z]+)\/(vehicles|updates|trips\/([^/]+))$/.exec(url.pathname);
    const region = match?.[1];
    const source = region && Object.hasOwn(FEEDS, region) ? FEEDS[region] : undefined;
    if (!match || !source) return json({ error: 'not-found' }, 404);
    let tripId: string | undefined;
    try {
      tripId = match[3] && decodeURIComponent(match[3]);
    } catch {
      return json({ error: 'not-found' }, 404);
    }
    const mode = url.searchParams.get('mode') ?? '';
    // several trips at once, for the board at one stop
    const wanted = match[2] === 'updates' ? url.searchParams.getAll('trip').slice(0, 40) : undefined;
    if (!tripId && !wanted && !['train', 'bus', 'ferry', 'tram', 'counts'].includes(mode)) {
      return json({ error: 'mode-not-built' }, 400);
    }
    const routeId = mode === 'train' ? undefined : (url.searchParams.get('route') ?? undefined);
    const query = tripId
      ? ''
      : wanted
        ? `?${new URLSearchParams(wanted.map((id) => ['trip', id]))}`
        : `?mode=${mode}${routeId ? `&route=${encodeURIComponent(routeId)}` : ''}`;

    const cache = (caches as unknown as { default: Cache }).default;
    const key = new Request(`${url.origin}${url.pathname}${query}`);
    const cached = await cache.match(key);
    if (cached) return cached;

    const stored = await env.ASSETS.fetch(new Request(`${url.origin}/data/${region}/live.json`));
    if (!stored.ok) return json({ error: 'no-timetable' }, 503);
    const index = (await stored.json()) as LiveIndex;

    try {
      const body = wanted
        ? await updates(index, source, wanted)
        : tripId
        ? await trip(index, source, tripId)
        : mode === 'train'
          ? await vehicles(index, source)
          : mode === 'counts'
            ? counts(index, await feed(`${source}/VehiclePositions`))
            : {
                generatedAt: now(),
                timeZone: index.timeZone,
                vehicles: vehiclesOf(
                  index,
                  mode as RouteMode,
                  await feed(`${source}/VehiclePositions`),
                  routeId,
                ),
              };
      const response = json(body, 200, CACHE_SECONDS);
      ctx.waitUntil(cache.put(key, response.clone()));
      return response;
    } catch (error) {
      console.error(error);
      return json({ error: 'feed-unavailable' }, 502);
    }
  },
};
