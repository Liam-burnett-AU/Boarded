// Built by vite.config.ts, which fills in the version and file list.
const CACHE = 'boarded-__VERSION__';
const FILES = __FILES__;
// timetable files seen before, kept across app updates for when there is no signal
const DATA = 'boarded-data';
const DATA_LIMIT = 300;
const SLOW_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('boarded-') && k !== CACHE && k !== DATA)
            // the version before stays: a screen still open on it needs its files
            .slice(0, -1)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** The newest timetable when it can be had, the last one seen when it cannot. */
async function timetable(event, request) {
  const cache = await caches.open(DATA);
  const fresh = fetch(request).then(async (response) => {
    if (response.ok) {
      await cache.put(request, response.clone());
      const keys = await cache.keys();
      await Promise.all(keys.slice(0, Math.max(0, keys.length - DATA_LIMIT)).map((k) => cache.delete(k)));
    }
    return response;
  });
  event.waitUntil(fresh.catch(() => {}));
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS));
  const first = await Promise.race([fresh.catch(() => undefined), slow]);
  return first?.ok ? first : ((await cache.match(request)) ?? fresh);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // live data under api/ is never cached, so it cannot be served stale
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  if (url.pathname.includes('/data/')) {
    event.respondWith(timetable(event, request));
    return;
  }

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = request.mode === 'navigate' ? './' : request;
      const found = await cache.match(key, { ignoreVary: true });
      if (found) return found;
      // a file only the older version had
      const older = request.mode === 'navigate' ? undefined : await caches.match(request, { ignoreVary: true });
      return older ?? fetch(request);
    }),
  );
});
