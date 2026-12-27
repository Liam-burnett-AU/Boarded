import { describe, expect, it } from 'vitest';
import { stopGroup } from '../src/timetable/format';
import { merged } from '../src/timetable/merge';
import type { Row } from '../src/timetable/split';

const feed = (tables: Record<string, Row[]>) => (table: string) => tables[table] ?? [];
async function all(rows: AsyncIterable<Row>) {
  const list: Row[] = [];
  for await (const row of rows) list.push(row);
  return list;
}

describe('joining regions', () => {
  const main = feed({
    stops: [{ stop_id: 'shared', stop_name: 'Main' }],
    routes: [{ route_id: 'R1', route_long_name: 'City' }],
  });
  const town = feed({
    stops: [{ stop_id: 'shared', stop_name: 'Again' }, { stop_id: 'm1', stop_name: 'River St' }],
    routes: [{ route_id: 'M300', route_long_name: 'Hospital' }],
  });
  const read = merged(main, [{ town: 'Mackay', read: town }]);

  it('keeps one copy of a shared stop and names the town on its routes', async () => {
    expect((await all(read('stops'))).map((s) => s.stop_name)).toEqual(['Main', 'River St']);
    expect((await all(read('routes'))).map((r) => r.route_long_name)).toEqual(['City', 'Hospital (Mackay)']);
  });

  it('refuses two feeds that claim the same route', async () => {
    const clash = merged(main, [{ town: 'X', read: feed({ routes: [{ route_id: 'R1' }] }) }]);
    await expect(all(clash('routes'))).rejects.toThrow('R1');
  });
});

describe('regional stop files', () => {
  it('groups regional stop numbers and leaves the rest alone', () => {
    expect(stopGroup('seq:810862')).toBe('8108');
    expect(stopGroup('seq:10802')).toBeNull();
    expect(stopGroup('seq:600016')).toBeNull();
    expect(stopGroup('seq:place_censta')).toBeNull();
  });
});
