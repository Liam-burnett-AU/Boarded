/** Registers the service worker and says when a newer version has arrived. */
export function registerWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  // the first visit also takes control, which is not an update
  const hadOne = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadOne) window.dispatchEvent(new Event('boarded:updated'));
  });
  navigator.serviceWorker.register('./sw.js').then(
    (registration) => {
      // a Home Screen app can stay open for days
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) registration.update().catch(() => {});
      });
    },
    (error: unknown) => console.warn('Offline support is unavailable', error),
  );
}
