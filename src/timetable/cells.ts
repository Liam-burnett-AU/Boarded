/** Bus stops are filed by map square, so the phone only loads what is on screen. */
export const CELLS_PER_DEGREE = 10;

export const cellOf = (lon: number, lat: number) =>
  `${Math.floor(lon * CELLS_PER_DEGREE)}_${Math.floor(lat * CELLS_PER_DEGREE)}`;

export function cellsIn(west: number, south: number, east: number, north: number): string[] {
  const range = (from: number, to: number) => {
    const first = Math.floor(from * CELLS_PER_DEGREE);
    return Array.from({ length: Math.floor(to * CELLS_PER_DEGREE) - first + 1 }, (_, i) => first + i);
  };
  return range(west, east).flatMap((x) => range(south, north).map((y) => `${x}_${y}`));
}
