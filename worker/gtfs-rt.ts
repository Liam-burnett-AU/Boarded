/**
 * Reads the few GTFS realtime fields Boarded needs. Unwanted messages are
 * skipped by length, which keeps the 2 MB trip updates feed cheap to read.
 */
const text = new TextDecoder();

class Reader {
  at = 0;
  private bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  get done(): boolean {
    return this.at >= this.bytes.length;
  }

  // no objects are created here: this runs hundreds of thousands of times
  private low = 0;

  number(): number {
    const first = this.bytes[this.at];
    if (first !== undefined && first < 0x80) {
      this.at++;
      this.low = first;
      return first;
    }
    let value = 0;
    let low = 0;
    let scale = 1;
    for (let shift = 0; shift < 70; shift += 7, scale *= 128) {
      const byte = this.bytes[this.at++];
      if (byte === undefined) throw new Error('Truncated feed');
      value += (byte & 0x7f) * scale;
      if (shift < 32) low |= (byte & 0x7f) << shift;
      if (byte < 0x80) {
        this.low = low;
        return value;
      }
    }
    throw new Error('Bad number in feed');
  }

  /** For signed fields: the low 32 bits. */
  int32(): number {
    this.number();
    return this.low | 0;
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
    const view = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.at, 4);
    this.at += 4;
    return view.getFloat32(0, true);
  }

  skip(wire: number): void {
    if (wire === 0) this.number();
    else if (wire === 1) this.at += 8;
    else if (wire === 2) {
      const length = this.number();
      if ((this.at += length) > this.bytes.length) throw new Error('Truncated feed');
    }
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

/** The trip a trip update is about, without reading the rest of it. */
function tripOf(bytes: Uint8Array): string {
  const reader = new Reader(bytes);
  while (!reader.done) {
    const tag = reader.number();
    if (tag === 10) {
      let tripId = '';
      fields(reader.data(), (field, _wire, r) => {
        if (field !== 1) return false;
        tripId = r.string();
        return true;
      });
      return tripId;
    }
    reader.skip(tag % 8);
  }
  return '';
}

/** Stop updates for the wanted trips only. */
export function tripUpdates(feed: Uint8Array, wanted: Set<string>): Map<string, StopUpdate[]> {
  const found = new Map<string, StopUpdate[]>();
  entities(feed, 3, (bytes) => {
    // find the trip first: nearly every trip in this feed is a bus we can ignore
    const tripId = tripOf(bytes);
    if (!wanted.has(tripId)) return;
    const updates: StopUpdate[] = [];
    fields(bytes, (field, _wire, r) => {
      if (field !== 2) return false;
      updates.push(stopUpdate(r.data()));
      return true;
    });
    found.set(tripId, updates);
  });
  return found;
}

export interface RawAlert {
  id: string;
  title: string;
  text: string;
  url: string;
  effect: number;
  routes: string[];
  stops: string[];
  periods: [number, number][];
}

/** The English wording, or whatever is first. */
function translated(bytes: Uint8Array): string {
  let found = '';
  fields(bytes, (field, _wire, r) => {
    if (field !== 1) return false;
    let value = '';
    let language = '';
    fields(r.data(), (f, _w, t) => {
      if (f === 1) return (value = t.string()), true;
      if (f === 2) return (language = t.string()), true;
    });
    if (!found || language.startsWith('en')) found = value;
    return true;
  });
  return found;
}

export function alerts(feed: Uint8Array): RawAlert[] {
  const list: RawAlert[] = [];
  fields(feed, (field, _wire, r) => {
    if (field !== 2) return false;
    let id = '';
    let body: Uint8Array | undefined;
    fields(r.data(), (f, _w, entity) => {
      if (f === 1) return (id = entity.string()), true;
      if (f === 5) return (body = entity.data()), true;
    });
    if (!body) return true;
    const alert: RawAlert = { id, title: '', text: '', url: '', effect: 8, routes: [], stops: [], periods: [] };
    fields(body, (f, _w, a) => {
      if (f === 1) {
        const period: [number, number] = [0, 0];
        fields(a.data(), (g, _x, p) => {
          if (g === 1) return (period[0] = p.number()), true;
          if (g === 2) return (period[1] = p.number()), true;
        });
        alert.periods.push(period);
      } else if (f === 5) {
        fields(a.data(), (g, _x, who) => {
          if (g === 2) return alert.routes.push(who.string()), true;
          if (g === 5) return alert.stops.push(who.string()), true;
        });
      } else if (f === 7) alert.effect = a.number();
      else if (f === 8) alert.url = translated(a.data());
      else if (f === 10) alert.title = translated(a.data());
      else if (f === 11) alert.text = translated(a.data());
      else return false;
      return true;
    });
    list.push(alert);
    return true;
  });
  return list;
}
