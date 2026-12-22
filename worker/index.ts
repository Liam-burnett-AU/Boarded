import type { LiveIndex, VehiclesResponse } from '../src/live/types.ts';
import { trains } from './live.ts';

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

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const url = new URL(request.url);
    const match = /^\/api\/([a-z]+)\/vehicles$/.exec(url.pathname);
    const region = match?.[1];
    const source = region && Object.hasOwn(FEEDS, region) ? FEEDS[region] : undefined;
    if (!source) return json({ error: 'not-found' }, 404);
    if (url.searchParams.get('mode') !== 'train') return json({ error: 'mode-not-built' }, 400);

    const cache = (caches as unknown as { default: Cache }).default;
    const key = new Request(`${url.origin}${url.pathname}?mode=train`);
    const cached = await cache.match(key);
    if (cached) return cached;

    const stored = await env.ASSETS.fetch(new Request(`${url.origin}/data/${region}/live.json`));
    if (!stored.ok) return json({ error: 'no-timetable' }, 503);
    const index = (await stored.json()) as LiveIndex;

    try {
      const [positions, updates] = await Promise.all([
        feed(`${source}/VehiclePositions`),
        // without delays the trains can still be shown where they are
        feed(`${source}/TripUpdates`).catch((error: unknown) => {
          console.warn(error);
          return null;
        }),
      ]);
      const body: VehiclesResponse = {
        generatedAt: Math.floor(Date.now() / 1000),
        timeZone: index.timeZone,
        vehicles: trains(index, positions, updates),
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
