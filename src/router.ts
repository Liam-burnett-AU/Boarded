export const TABS = [
  { path: '/', label: 'Nearby' },
  { path: '/map', label: 'Map' },
  { path: '/trips', label: 'Trips' },
  { path: '/search', label: 'Search' },
  { path: '/alerts', label: 'Alerts' },
] as const;

export type TabPath = (typeof TABS)[number]['path'];
export type Path = TabPath | '/about' | '/map/trains' | '/map/buses' | '/map/ferries';

const PATHS: readonly string[] = [...TABS.map((t) => t.path), '/about', '/map/trains', '/map/buses', '/map/ferries'];

export function parseHash(hash: string): Path {
  const path = hash.replace(/^#/, '') || '/';
  return PATHS.includes(path) ? (path as Path) : '/';
}

/** Inner screens get a back button, because standalone mode has no toolbar. */
export function parentOf(path: Path): TabPath | null {
  if (path === '/about') return '/';
  return path.startsWith('/map/') ? '/map' : null;
}
