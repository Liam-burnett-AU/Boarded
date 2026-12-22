/**
 * Reads the few GTFS realtime fields Boarded needs. Unwanted messages are
 * skipped by length, which keeps the 2 MB trip updates feed cheap to read.
 */
const text = new TextDecoder();

class Reader {
  at = 0;
  private bytes: Uint8Array;
  private view: DataView;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get done(): boolean {
    return this.at >= this.bytes.length;
  }

  /** Unsigned value, and the low 32 bits for signed fields. */
  private read(): [number, number] {
    let value = 0;
    let low = 0;
    for (let shift = 0; shift < 70; shift += 7) {
      const byte = this.bytes[this.at++];
      if (byte === undefined) throw new Error('Truncated feed');
      value += (byte & 0x7f) * 2 ** shift;
      if (shift < 32) low |= (byte & 0x7f) << shift;
      if (byte < 0x80) return [value, low];
    }
    throw new Error('Bad number in feed');
  }

  number(): number {
    return this.read()[0];
  }

  int32(): number {
    return this.read()[1];
  }

  data(): Uint8Array {
    const length = this.number();
    if (this.at + length > this.bytes.length) throw new Error('Truncated feed');
    return this.bytes.subarray(this.at, (this.at += length));
  }

  string(): string {
    return text.decode(this.data());
  }

  float(): number {
    this.at += 4;
    return this.view.getFloat32(this.at - 4, true);
  }

  skip(wire: number): void {
    if (wire === 0) this.number();
    else if (wire === 1) this.at += 8;
    else if (wire === 2) this.data();
    else if (wire === 5) this.at += 4;
    else throw new Error(`Unknown wire type ${wire}`);
  }
}

function fields(bytes: Uint8Array, visit: (field: number, wire: number, r: Reader) => boolean | void) {
  const reader = new Reader(bytes);
  while (!reader.done) {
    const tag = reader.number();
    const wire = tag % 8;
    if (!visit(Math.floor(tag / 8), wire, reader)) reader.skip(wire);
  }
}

export interface Position {
  id: string;
  label: string;
  tripId: string;
  routeId: string;
  lat: number;
  lon: number;
  stopSequence: number;
  stopId: string;
  time: number;
}

function position(bytes: Uint8Array): Position {
  const v: Position = { id: '', label: '', tripId: '', routeId: '', lat: NaN, lon: NaN, stopSequence: 0, stopId: '', time: 0 };
  fields(bytes, (field, _wire, r) => {
    if (field === 1) {
      fields(r.data(), (f, _w, t) => {
        if (f === 1) return (v.tripId = t.string()), true;
        if (f === 5) return (v.routeId = t.string()), true;
      });
    } else if (field === 2) {
      fields(r.data(), (f, _w, p) => {
        if (f === 1) return (v.lat = p.float()), true;
        if (f === 2) return (v.lon = p.float()), true;
      });
    } else if (field === 3) v.stopSequence = r.number();
    else if (field === 5) v.time = r.number();
    else if (field === 7) v.stopId = r.string();
    else if (field === 8) {
      fields(r.data(), (f, _w, d) => {
        if (f === 1) return (v.id = d.string()), true;
        if (f === 2) return (v.label = d.string()), true;
      });
    } else return false;
    return true;
  });
  return v;
}

/** Calls back with the chosen member of every entity in a feed. */
function entities(feed: Uint8Array, member: number, visit: (bytes: Uint8Array) => void): void {
  fields(feed, (field, _wire, r) => {
    if (field !== 2) return false;
    fields(r.data(), (f, _w, entity) => {
      if (f === member) return visit(entity.data()), true;
    });
    return true;
  });
}

export function vehiclePositions(feed: Uint8Array): Position[] {
  const list: Position[] = [];
  entities(feed, 4, (bytes) => list.push(position(bytes)));
  return list;
}

export interface StopUpdate {
  sequence: number;
  stopId: string;
  time: number | null;
  delay: number | null;
}

function stopUpdate(bytes: Uint8Array): StopUpdate {
  const u: StopUpdate = { sequence: -1, stopId: '', time: null, delay: null };
  let departure: Uint8Array | undefined;
  let arrival: Uint8Array | undefined;
  fields(bytes, (field, _wire, r) => {
    if (field === 1) u.sequence = r.number();
    else if (field === 2) arrival = r.data();
    else if (field === 3) departure = r.data();
    else if (field === 4) u.stopId = r.string();
    else return false;
    return true;
  });
  // arrival first, falling back to departure for anything it leaves out
  for (const event of [arrival, departure]) {
    if (!event) continue;
    fields(event, (field, _wire, r) => {
      if (field === 1) {
        const delay = r.int32();
        u.delay ??= delay;
      } else if (field === 2) {
        const time = r.number();
        u.time ??= time;
      } else return false;
      return true;
    });
  }
  return u;
}

/** Stop updates for the wanted trips only. */
export function tripUpdates(feed: Uint8Array, wanted: Set<string>): Map<string, StopUpdate[]> {
  const found = new Map<string, StopUpdate[]>();
  entities(feed, 3, (bytes) => {
    let tripId = '';
    const updates: Uint8Array[] = [];
    fields(bytes, (field, _wire, r) => {
      if (field === 1) {
        fields(r.data(), (f, _w, t) => {
          if (f === 1) return (tripId = t.string()), true;
        });
      } else if (field === 2) updates.push(r.data());
      else return false;
      return true;
    });
    if (wanted.has(tripId)) found.set(tripId, updates.map(stopUpdate));
  });
  return found;
}
