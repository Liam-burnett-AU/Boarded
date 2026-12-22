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

export function lineName(routeId: string): string {
  const match = /^(?:[a-z]+:)?([A-Z]{2})([A-Z]{2})-/.exec(routeId);
  const name = match && (LINES[match[2]!] ?? LINES[match[1]!]);
  return name ? `${name} line` : 'Train';
}
