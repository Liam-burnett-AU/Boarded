type Point = [number, number];

/** Douglas-Peucker: drops points that are within the tolerance of a straight line. */
export function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) return points;
  const [ax, ay] = points[0]!;
  const [bx, by] = points[points.length - 1]!;
  const length = Math.hypot(bx - ax, by - ay);
  let worst = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]!;
    const distance = length
      ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length
      : Math.hypot(x - ax, y - ay);
    if (distance > worst) [worst, at] = [distance, i];
  }
  if (worst <= tolerance) return [points[0]!, points[points.length - 1]!];
  return [
    ...simplify(points.slice(0, at + 1), tolerance),
    ...simplify(points.slice(at), tolerance).slice(1),
  ];
}
