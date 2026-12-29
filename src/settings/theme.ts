/** Dark is the app's own look; light can be chosen, or follow the phone. */
export const THEMES = ['dark', 'light', 'auto'] as const;
export type Theme = (typeof THEMES)[number];

const KEY = 'boarded:theme';
const light = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)');

export function savedTheme(): Theme {
  const found = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
  return THEMES.find((t) => t === found) ?? 'dark';
}

export function isLight(): boolean {
  const theme = savedTheme();
  const phone = light();
  return theme === 'light' || (theme === 'auto' && Boolean(phone && phone.matches));
}

function apply(): void {
  const on = isLight();
  document.documentElement.dataset.theme = on ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#f4f5fb' : '#0b0c1e');
}

export function setTheme(theme: Theme): void {
  localStorage.setItem(KEY, theme);
  apply();
}

export function startTheme(): void {
  apply();
  const phone = light();
  if (phone) phone.addEventListener('change', apply);
}
