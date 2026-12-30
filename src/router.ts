import { language, tr } from './i18n/index.ts';
export const TABS = [
  { path: '/', label: language === 'zh' ? '首页' : 'Home' },
  { path: '/map', label: tr("Map") },
  { path: '/trips', label: tr("Trips") },
  { path: '/alerts', label: tr("Alerts") },
] as const;

export type TabPath = (typeof TABS)[number]['path'];
export type Path = TabPath | '/about' | '/map/trains' | '/map/buses' | '/map/ferries' | '/map/trams' | '/trips/onboard' | '/trips/ride' | '/trips/map' | '/trips/add' | '/guess' | '/search' | '/fireworks' | '/settings' | LongDistancePath | `/stop/${string}`;

export type LongDistancePath = '/map/long-distance' | `/map/long-distance/${string}`;

export const isLongDistance = (path: string): path is LongDistancePath =>
  /^\/map\/long-distance(\/[a-z-]+)?$/.test(path);

const PATHS: readonly string[] = [...TABS.map((t) => t.path), '/about', '/map/trains', '/map/buses', '/map/ferries', '/map/trams', '/trips/onboard', '/trips/ride', '/trips/map', '/trips/add', '/guess', '/search', '/fireworks', '/settings'];

export function parseHash(hash: string): Path {
  const path = hash.replace(/^#/, '') || '/';
  return PATHS.includes(path) || isLongDistance(path) || /^\/stop\/[\w~-]+$/.test(path) ? (path as Path) : '/';
}

/** Inner screens get a back button, because standalone mode has no toolbar. */
export function parentOf(path: Path): Path | null {
  if (path === '/about' || path === '/guess' || path === '/fireworks' || path === '/settings' || path === '/search' || path.startsWith('/stop/')) return '/';
  if (path === '/trips/ride') return '/trips/onboard';
  if (path === '/trips/onboard' || path === '/trips/add' || path === '/trips/map') return '/trips';
  if (path.startsWith('/map/long-distance/')) return '/map/long-distance';
  return path.startsWith('/map/') ? '/map' : null;
}
