/** Grouping platforms into places, and finding the closest. No browser code here. */
import { baseName } from '../plan/data.ts';
import { metres } from '../plan/raptor.ts';
import type { PlanStops } from '../timetable/planfile.ts';

export interface StopGroup {
  name: string;
  ids: string[];
  lat: number;
  lon: number;
}

/** Same name and within a short walk: the platforms of one place. */
const SAME_PLACE = 400;
const FURTHEST = 3000;

export function groupStops(stops: PlanStops): StopGroup[] {
  const named = new Map<string, StopGroup[]>();
  const groups: StopGroup[] = [];
  for (const [id, full, lat, lon] of stops) {
    const name = baseName(full);
    const sameName = named.get(name) ?? [];
    let group = sameName.find((g) => metres(g, { name, lat, lon }) <= SAME_PLACE);
    if (!group) {
      group = { name, ids: [], lat, lon };
      sameName.push(group);
      named.set(name, sameName);
      groups.push(group);
    }
    group.ids.push(id);
  }
  return groups;
}

const isStation = (g: StopGroup) => / station\b/i.test(g.name);

/** The closest few, always with a train or busway station if one is walkable. */
export function closest(groups: StopGroup[], here: { lat: number; lon: number }, count = 3): StopGroup[] {
  const from = { name: '', ...here };
  const sorted = groups
    .map((g) => ({ g, d: metres(from, g) }))
    .sort((a, b) => a.d - b.d);
  // further than this is not "nearby"
  const list = sorted.filter((s) => s.d <= FURTHEST).slice(0, count).map((s) => s.g);
  if (!list.some(isStation)) {
    const station = sorted.find((s) => s.d <= 2000 && isStation(s.g));
    if (station) list[Math.min(list.length, count - 1)] = station.g;
  }
  return list;
}
