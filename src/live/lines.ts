/**
 * Train route IDs are pairs of places, such as "SHCL-4417" for Shorncliffe to
 * Cleveland. People know the lines, so name the end that is outside the city.
 */
const LINES: Record<string, string> = {
  BD: 'Airport',
  BN: 'Beenleigh',
  CA: 'Caboolture',
  CL: 'Cleveland',
  DB: 'Doomben',
  FG: 'Ferny Grove',
  GY: 'Gympie North',
  IP: 'Ipswich',
  NA: 'Sunshine Coast',
  RP: 'Redcliffe Peninsula',
  RW: 'Rosewood',
  SH: 'Shorncliffe',
  SP: 'Springfield',
  VL: 'Gold Coast',
};

/**
 * A through train is on one line until the city and another after it, so it is
 * named after the line it is on now.
 */
export function lineName(routeId: string, beforeCity = false): string {
  const match = /^(?:[a-z]+:)?([A-Z]{2})([A-Z]{2})-/.exec(routeId);
  if (!match) return 'Train';
  const [from, to] = [LINES[match[1]!], LINES[match[2]!]];
  const name = beforeCity ? (from ?? to) : (to ?? from);
  return name ? `${name} line` : 'Train';
}

/** The line a through train moves on to after the city, or null. */
export function continuesTo(routeId: string, beforeCity: boolean): string | null {
  const now = lineName(routeId, true);
  const later = lineName(routeId, false);
  return beforeCity && now !== later ? later.replace(/ line$/, '') : null;
}

/** Line colours, following TransLink's current network map (the one posted on trains). */
export const COLOURS = {
  green: '#1fb866',
  red: '#f0384a',
  purple: '#c45ab8',
  blue: '#3f7fe0',
  yellow: '#ffc20e',
  sky: '#45c6ee',
} as const;

const PLACE_COLOUR: Record<string, string> = {
  BD: COLOURS.yellow,
  BN: COLOURS.red,
  CA: COLOURS.green,
  CL: COLOURS.blue,
  DB: COLOURS.purple,
  FG: COLOURS.red,
  GY: COLOURS.green,
  IP: COLOURS.green,
  NA: COLOURS.green,
  RP: COLOURS.sky,
  RW: COLOURS.green,
  SH: COLOURS.blue,
  SP: COLOURS.sky,
  VL: COLOURS.yellow,
};

/** For the key on the map: colour and the lines that use it. */
export const KEY: [string, string][] = [
  [COLOURS.green, 'T1 Ipswich, Rosewood, Caboolture and Sunshine Coast'],
  [COLOURS.sky, 'T2 Springfield and Redcliffe Peninsula'],
  [COLOURS.purple, 'T3 Doomben'],
  [COLOURS.blue, 'T4 Cleveland and Shorncliffe'],
  [COLOURS.yellow, 'T5 Gold Coast and Airport'],
  [COLOURS.red, 'T6 Beenleigh and Ferny Grove'],
];

export const OTHER = '#a9b9dc';

/** The colours at each end of a route: a through train changes colour in the city. */
export function routeColours(routeId: string): { from: string; to: string } {
  const match = /^(?:[a-z]+:)?([A-Z]{2})([A-Z]{2})-/.exec(routeId);
  const from = match ? PLACE_COLOUR[match[1]!] : undefined;
  const to = match ? PLACE_COLOUR[match[2]!] : undefined;
  return { from: from ?? to ?? OTHER, to: to ?? from ?? OTHER };
}
