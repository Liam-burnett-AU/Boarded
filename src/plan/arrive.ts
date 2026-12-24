/**
 * "Arrive by" is the same search run backwards in time: reverse every trip,
 * search from the destination, then turn the answer the right way round.
 */
import type { Journey, Leg, Network } from './raptor.ts';
import { planner } from './raptor.ts';

export function reverseNetwork(network: Network): Network {
  return {
    stops: network.stops,
    patterns: network.patterns.map((p) => ({
      ...p,
      stops: [...p.stops].reverse(),
      trips: p.trips.map((t) => {
        const last = t.offsets[t.offsets.length - 1]!;
        return {
          id: t.id,
          start: -(t.start + last),
          offsets: t.offsets.map((_, i) => last - t.offsets[t.offsets.length - 1 - i]!),
        };
      }),
    })),
  };
}

function mirrorLeg(leg: Leg, names: Map<string, string>): Leg {
  const times = { start: -leg.end, end: -leg.start };
  if (leg.kind === 'walk') return { kind: 'walk', from: leg.to, to: leg.from, ...times };
  const calls = [...leg.calls].reverse();
  return {
    ...leg,
    ...times,
    calls,
    towards: names.get(calls[calls.length - 1]!) ?? leg.towards,
    stops: [...leg.stops].reverse().map((s) => ({ ...s, time: -s.time })),
    boardAt: calls.length - leg.boardAt - leg.stops.length,
  };
}

export function arriveByPlanner(network: Network) {
  const plan = planner(reverseNetwork(network));
  const names = new Map(network.stops.map((s) => [s.id, s.name]));
  /** Journeys arriving no later than `by`, the latest departure first. */
  return (origin: Parameters<typeof plan>[0], target: Parameters<typeof plan>[1], by: number): Journey[] =>
    plan(target, origin, -by).map((j) => ({
      start: -j.end,
      end: -j.start,
      legs: [...j.legs].reverse().map((leg) => mirrorLeg(leg, names)),
    }));
}
