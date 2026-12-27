/** The scheduled departure board for one stop, built from the small files. */
import {
  BLOCK_SECONDS,
  fileName, stopGroup,
  type DepartureList,
  type Manifest,
  type Services,
  type StopFile,
} from './format.ts';
import { addDays, runsOn } from './time.ts';

export interface BoardEntry {
  /** seconds after midnight of the requested date, so it can pass 86400 */
  time: number;
  serviceDate: string;
  stopId: string;
  platform: string;
  routeId: string;
  headsign: string;
  tripId: string;
}

export async function board(
  load: <T>(path: string) => Promise<T>,
  stopId: string,
  date: string,
  from: number,
  windowSeconds = 3600,
): Promise<BoardEntry[]> {
  const manifest = await load<Manifest>('manifest.json');
  const id = stopId.includes(':') ? stopId : `${manifest.region}:${stopId}`;
  const services = await load<Services>('services.json');
  const entries: BoardEntry[] = [];

  async function addStop(stop: StopFile): Promise<void> {
    // yesterday's late trips, today's, and tomorrow's if the window passes midnight
    for (const dayOffset of [-1, 0, 1]) {
      const serviceDate = addDays(date, dayOffset);
      const low = from - dayOffset * 86400;
      const high = low + windowSeconds;
      if (high < 0) continue;

      let lists: DepartureList[];
      if (stop.blocks) {
        const wanted = stop.blocks.filter(
          (b) => (b + 1) * BLOCK_SECONDS > low && b * BLOCK_SECONDS <= high,
        );
        lists = await Promise.all(
          wanted.map((b) => load<DepartureList>(`stops/${fileName(stop.id)}/${b}.json`)),
        );
      } else {
        lists = [stop as DepartureList];
      }

      for (const list of lists) {
        for (const [time, route, service, headsign, tripId] of list.departures) {
          if (time < low || time > high) continue;
          if (!runsOn(services[list.services[service]!]!, serviceDate)) continue;
          entries.push({
            time: time + dayOffset * 86400,
            serviceDate,
            stopId: stop.id,
            platform: stop.platform,
            routeId: list.routes[route]!,
            headsign: list.headsigns[headsign]!,
            tripId,
          });
        }
      }
    }
  }

  async function read(stopId: string): Promise<StopFile> {
    const group = stopGroup(stopId);
    if (!group) return load<StopFile>(`stops/${fileName(stopId)}.json`);
    const found = (await load<Record<string, StopFile>>(`stops/g/${group}.json`))[fileName(stopId)];
    if (!found) throw new Error(`Unknown stop ${stopId}`);
    return found;
  }

  const stop = await read(id);
  await addStop(stop);
  for (const child of stop.children ?? []) await addStop(await read(child));
  return entries.sort((a, b) => a.time - b.time);
}
