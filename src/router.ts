export const TABS = [
  { path: '/', label: 'Nearby' },
  { path: '/map', label: 'Map' },
  { path: '/search', label: 'Search' },
  { path: '/alerts', label: 'Alerts' },
  { path: '/trips', label: 'My trips' },
] as const;

export type TabPath = (typeof TABS)[number]['path'];
export type Path = TabPath | '/about';

const PATHS: readonly string[] = [...TABS.map((t) => t.path), '/about'];

export function parseHash(hash: string): Path {
  const path = hash.replace(/^#/, '') || '/';
  return PATHS.includes(path) ? (path as Path) : '/';
}

/** Inner screens get a back button, because standalone mode has no toolbar. */
export function parentOf(path: Path): TabPath | null {
  return path === '/about' ? '/' : null;
}
