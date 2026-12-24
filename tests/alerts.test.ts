import { describe, expect, it } from 'vitest';
import { concerns, isNow, labelsOf, paragraphs, sortAlerts, startsAt, tidy } from '../src/alerts/match';
import type { Alert } from '../src/live/types';
import { currentAlerts } from '../worker/live';

// a tiny protobuf writer, to make up a feed
function varint(value: number): number[] {
  const out: number[] = [];
  let v = BigInt(value);
  do {
    out.push(Number(v & 127n) | (v > 127n ? 128 : 0));
    v >>= 7n;
  } while (v);
  return out;
}
const int = (field: number, value: number) => [...varint(field * 8), ...varint(value)];
const msg = (field: number, ...parts: number[][]) => {
  const body = parts.flat();
  return [...varint(field * 8 + 2), ...varint(body.length), ...body];
};
const str = (field: number, value: string) => msg(field, [...new TextEncoder().encode(value)]);
const words = (field: number, value: string) => msg(field, msg(1, str(1, value), str(2, 'en-AU')));

const entity = (id: string, start: number, end: number, url: string) =>
  msg(2, str(1, id), msg(5,
    msg(1, int(1, start), int(2, end)),
    msg(5, str(2, 'SHCL-5')),
    msg(5, str(5, 'place_x')),
    int(6, 10),
    words(8, url),
    words(10, `Title ${id}`),
    words(11, 'Made up text'),
  ));

const alert = (title: string, routes: string[], periods: [number, number][] = []): Alert => ({
  id: title, title, text: '', url: '', effect: 8, routes, stops: [], periods,
});

describe('alert feed', () => {
  it('reads alerts, drops finished ones and unsafe links', () => {
    const feed = new Uint8Array([
      ...entity('a', 100, 2000, 'https://example.com/a'),
      ...entity('old', 100, 500, 'https://example.com/old'),
      ...entity('b', 100, 0, 'javascript:alert(1)'),
    ]);
    const found = currentAlerts('seq', feed, 1000);
    expect(found.map((a) => [a.id, a.url])).toEqual([['seq:a', 'https://example.com/a'], ['seq:b', '']]);
    expect(found[0]).toMatchObject({
      title: 'Title a', text: 'Made up text', effect: 8, routes: ['seq:SHCL-5'], stops: ['seq:place_x'], periods: [[100, 2000]],
    });
  });
});

describe('my routes', () => {
  it('names a route as people do, and both lines of a through train', () => {
    expect(labelsOf(alert('x', ['seq:333-5', 'seq:F1-2', 'seq:SHCL-5']))).toEqual(['333', 'F1', 'Shorncliffe', 'Cleveland']);
    expect(['Cleveland line', ' cleveland ', 'Route 333'].map(tidy)).toEqual(['cleveland', 'cleveland', '333']);
  });

  it('gives run together sentences their own paragraphs', () => {
    expect(paragraphs('Travel changes.On Monday it closes at 2.30pm.')).toBe('Travel changes.\n\nOn Monday it closes at 2.30pm.');
  });

  it('puts my routes first, then what is on now, then the soonest', () => {
    const mine = new Set(['333']);
    const list = [
      alert('later', ['seq:1-1'], [[5000, 6000]]),
      alert('now', ['seq:2-1'], [[0, 9000]]),
      alert('mine', ['seq:333-1'], [[8000, 9000]]),
      alert('soon', ['seq:3-1'], [[2000, 3000]]),
    ];
    expect(sortAlerts(list, mine, 1000).map((a) => a.title)).toEqual(['mine', 'now', 'soon', 'later']);
    expect(concerns(list[2]!, mine)).toBe(true);
    expect([isNow(list[0]!, 1000), startsAt(list[0]!, 1000)]).toEqual([false, 5000]);
  });
});
