/**
 * Finds journeys with the RAPTOR method: one round for each vehicle boarded,
 * so the answers with fewer changes come out first. Runs on the phone.
 */
export interface Place {
  name: string;
  lat: number;
  lon: number;
}

export interface Trip {
  id: string;
  start: number;
  /** seconds after the start, one for each stop of the pattern */
  offsets: number[];
}

export interface Pattern {
  routeId: string;
  number: string;
  /** GTFS route type */
  type: number;
  stops: number[];
  trips: Trip[];
  /** long distance trains: only for trips at least this many metres */
  minimum?: number;
}

export interface Stop extends Place {
  id: string;
}

export interface Network {
  stops: Stop[];
  patterns: Pattern[];
}

export type Leg =
  | { kind: 'walk'; from: Place; to: Place; start: number; end: number }
  | {
      kind: 'ride';
      routeId: string;
      number: string;
      type: number;
      tripId: string;
      /** where this vehicle ends up */
      towards: string;
      /** from boarding to getting off, with times */
      stops: (Stop & { time: number })[];
      start: number;
      end: number;
      /** where the board stop sits in the whole trip */
      boardAt: number;
      /** every stop ID of the trip, to say how far away the vehicle is */
      calls: string[];
    };

export interface Journey {
  legs: Leg[];
  start: number;
  end: number;
}

const WALK_SPEED = 1.25; // metres a second
const DETOUR = 1.3; // streets are not straight lines
const ACCESS = 1200; // furthest walk to a first or from a last stop
const TRANSFER = 350; // furthest walk between two vehicles
const CHANGE = 60; // seconds to get from one vehicle to the next
const ROUNDS = 5;

export function metres(a: Place, b: Place): number {
  const y = (a.lat - b.lat) * 111_000;
  const x = (a.lon - b.lon) * 111_000 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(x, y);
}

export const walkSeconds = (a: Place, b: Place) => Math.round((metres(a, b) * DETOUR) / WALK_SPEED);

/** Stops filed by small squares, to find the ones close to a point quickly. */
function grid(stops: Stop[]) {
  const SIZE = 0.005;
  const cells = new Map<string, number[]>();
  stops.forEach((s, i) => {
    const key = `${Math.floor(s.lon / SIZE)},${Math.floor(s.lat / SIZE)}`;
    const list = cells.get(key);
    if (list) list.push(i);
    else cells.set(key, [i]);
  });
  return (p: Place, within: number): number[] => {
    const reach = Math.ceil(within / 450);
    const [x, y] = [Math.floor(p.lon / SIZE), Math.floor(p.lat / SIZE)];
    const found: number[] = [];
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dy = -reach; dy <= reach; dy++) {
        for (const i of cells.get(`${x + dx},${y + dy}`) ?? []) {
          if (metres(p, stops[i]!) <= within) found.push(i);
        }
      }
    }
    return found;
  };
}

type Step =
  | { kind: 'ride'; pattern: number; trip: Trip; board: number; alight: number }
  | { kind: 'walk'; from: number }
  | { kind: 'start' };

export function planner(network: Network) {
  const { stops, patterns } = network;
  const near = grid(stops);
  const serving: [number, number][][] = stops.map(() => []);
  patterns.forEach((p, i) => p.stops.forEach((s, at) => serving[s]!.push([i, at])));

  /** Stops to walk to from a point: all close by, or else the nearest few. */
  function access(p: Place): number[] {
    for (const within of [ACCESS, 3000, 8000]) {
      const found = near(p, within);
      if (found.length) {
        return within === ACCESS ? found : found.sort((a, b) => metres(p, stops[a]!) - metres(p, stops[b]!)).slice(0, 8);
      }
    }
    return [];
  }

  /** Earliest arrivals leaving at or after `depart`, one for each number of vehicles. */
  function search(origin: Place, target: Place, depart: number): Journey[] {
    const n = stops.length;
    const best = new Float64Array(n).fill(Infinity);
    const egress = new Map(access(target).map((s) => [s, walkSeconds(stops[s]!, target)]));
    if (!egress.size) return [];
    const rounds: { arrive: Float64Array; how: Map<number, Step>; walked: Map<number, Step> }[] = [];

    let previous = new Float64Array(n).fill(Infinity);
    let marked = new Set<number>();
    for (const s of access(origin)) {
      previous[s] = depart + walkSeconds(origin, stops[s]!);
      best[s] = previous[s]!;
      marked.add(s);
    }
    rounds.push({ arrive: previous, how: new Map([...marked].map((s) => [s, { kind: 'start' }])), walked: new Map() });

    let bestTarget = Infinity;
    const journeys: Journey[] = [];
    for (let round = 1; round <= ROUNDS && marked.size; round++) {
      const arrive = previous.slice();
      const how = new Map<number, Step>();
      const walked = new Map<number, Step>();
      // the first marked stop of each pattern that serves a marked stop
      const queue = new Map<number, number>();
      for (const s of marked) {
        for (const [p, at] of serving[s]!) queue.set(p, Math.min(at, queue.get(p) ?? at));
      }
      const improved = new Set<number>();

      for (const [p, first] of queue) {
        const pattern = patterns[p]!;
        let trip: Trip | undefined;
        let board = -1;
        for (let at = first; at < pattern.stops.length; at++) {
          const stop = pattern.stops[at]!;
          if (trip) {
            const time = trip.start + trip.offsets[at]!;
            const far =
              !pattern.minimum || metres(stops[pattern.stops[board]!]!, stops[stop]!) >= pattern.minimum;
            if (far && time < Math.min(best[stop]!, bestTarget)) {
              arrive[stop] = time;
              best[stop] = time;
              how.set(stop, { kind: 'ride', pattern: p, trip, board, alight: at });
              improved.add(stop);
            }
          }
          // could an earlier trip be caught here?
          const ready = previous[stop]! + (round > 1 ? CHANGE : 0);
          if (ready < Infinity && (!trip || ready <= trip.start + trip.offsets[at]!)) {
            let soonest = trip ? trip.start + trip.offsets[at]! : Infinity;
            for (const t of pattern.trips) {
              const leaves = t.start + t.offsets[at]!;
              if (leaves >= ready && leaves < soonest) {
                soonest = leaves;
                trip = t;
                board = at;
              }
            }
          }
        }
      }

      // walk on from wherever a vehicle got to
      for (const s of [...improved]) {
        for (const other of near(stops[s]!, TRANSFER)) {
          const time = arrive[s]! + walkSeconds(stops[s]!, stops[other]!);
          if (other !== s && time < Math.min(best[other]!, bestTarget)) {
            arrive[other] = time;
            best[other] = time;
            walked.set(other, { kind: 'walk', from: s });
            improved.add(other);
          }
        }
      }

      rounds.push({ arrive, how, walked });

      let end = Infinity;
      let last = -1;
      for (const [s, walk] of egress) {
        if (improved.has(s) && arrive[s]! + walk < end) [end, last] = [arrive[s]! + walk, s];
      }
      if (end < bestTarget) {
        bestTarget = end;
        journeys.push(build(rounds, last, origin, target, depart));
      }
      previous = arrive;
      marked = improved;
    }
    return journeys;
  }

  function build(
    rounds: { arrive: Float64Array; how: Map<number, Step>; walked: Map<number, Step> }[],
    last: number,
    origin: Place,
    target: Place,
    depart: number,
  ): Journey {
    const legs: Leg[] = [];
    let at = last;
    let round = rounds.length - 1;
    const end = rounds[round]!.arrive[last]! + walkSeconds(stops[last]!, target);
    legs.push({ kind: 'walk', from: stops[last]!, to: target, start: rounds[round]!.arrive[last]!, end });

    while (round > 0) {
      const walk = rounds[round]!.walked.get(at);
      if (walk?.kind === 'walk') {
        const from = walk.from;
        const time = rounds[round]!.arrive[at]!;
        legs.push({ kind: 'walk', from: stops[from]!, to: stops[at]!, start: time - walkSeconds(stops[from]!, stops[at]!), end: time });
        at = from;
      }
      const step = rounds[round]!.how.get(at);
      if (step?.kind !== 'ride') {
        round--; // the arrival here was carried over from an earlier round
        continue;
      }
      const pattern = patterns[step.pattern]!;
      const time = (i: number) => step.trip.start + step.trip.offsets[i]!;
      legs.push({
        kind: 'ride',
        routeId: pattern.routeId,
        number: pattern.number,
        type: pattern.type,
        tripId: step.trip.id,
        towards: stops[pattern.stops.at(-1)!]!.name,
        stops: pattern.stops.slice(step.board, step.alight + 1).map((s, i) => ({ ...stops[s]!, time: time(step.board + i) })),
        start: time(step.board),
        end: time(step.alight),
        boardAt: step.board,
        calls: pattern.stops.map((s) => stops[s]!.id),
      });
      at = pattern.stops[step.board]!;
      round--;
    }

    legs.reverse();
    // leave home just in time for the first vehicle rather than waiting at the stop
    const firstRide = legs.find((l) => l.kind === 'ride')!;
    const walk = walkSeconds(origin, firstRide.stops[0]!);
    const leave = Math.max(depart, firstRide.start - walk - CHANGE);
    const before = legs.indexOf(firstRide);
    legs.splice(0, before, { kind: 'walk', from: origin, to: firstRide.stops[0]!, start: leave, end: leave + walk });
    return { legs: legs.filter((l) => l.kind === 'ride' || l.end - l.start > 20), start: leave, end };
  }

  /** Up to four choices: the quickest, ones with fewer changes, and the next after. */
  return function plan(origin: Place, target: Place, depart: number): Journey[] {
    const found = search(origin, target, depart);
    const quickest = found.at(-1);
    if (quickest) {
      const first = quickest.legs.find((l) => l.kind === 'ride')!;
      const later = first.start + 60 - walkSeconds(origin, first.stops[0]!);
      found.push(...search(origin, target, Math.max(depart + 60, later)).slice(-1));
    }
    if (metres(origin, target) <= 2500) {
      const end = depart + walkSeconds(origin, target);
      found.push({ legs: [{ kind: 'walk', from: origin, to: target, start: depart, end }], start: depart, end });
    }
    const soonest = Math.min(...found.map((j) => j.end));
    const rides = (j: Journey) => j.legs.filter((l) => l.kind === 'ride');
    const key = (j: Journey) => rides(j).map((l) => (l.kind === 'ride' ? `${l.tripId}@${l.start}` : '')).join('|');
    const unique = new Map(found.map((j) => [key(j), j]));
    return [...unique.values()]
      // drop choices that are much slower without saving a change
      .filter((j) => j.end <= soonest + 1800 || rides(j).length < Math.min(...found.filter((f) => f.end === soonest).map((f) => rides(f).length)))
      .sort((a, b) => a.end - b.end || rides(a).length - rides(b).length)
      .slice(0, 4);
  };
}
