/** GTFS times count from the start of the service day and can pass 24:00:00. */
export function parseGtfsTime(text: string): number {
  const match = /^\s*(\d{1,2}):([0-5]\d):([0-5]\d)\s*$/.exec(text);
  if (!match) throw new Error(`Bad GTFS time: "${text}"`);
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/** Wall clock time, such as "00:05", for a time that may belong to the day before. */
export function formatClock(seconds: number): string {
  const day = ((seconds % 86400) + 86400) % 86400;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(day / 3600))}:${pad(Math.floor((day % 3600) / 60))}`;
}

export interface Service {
  /** Monday to Sunday, such as "1111100" */
  days: string;
  start: string;
  end: string;
  /** Dates from calendar_dates.txt, as YYYYMMDD */
  added: string[];
  removed: string[];
}

function toUtc(date: string): number {
  return Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6, 8));
}

export function addDays(date: string, days: number): string {
  return new Date(toUtc(date) + days * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '');
}

export function runsOn(service: Service, date: string): boolean {
  if (service.removed.includes(date)) return false;
  if (service.added.includes(date)) return true;
  if (date < service.start || date > service.end) return false;
  const mondayFirst = (new Date(toUtc(date)).getUTCDay() + 6) % 7;
  return service.days[mondayFirst] === '1';
}

/** The date and time of day in a region's own time zone. */
export function localNow(timeZone: string, now = new Date()): { date: string; seconds: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-AU', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}${parts.month}${parts.day}`,
    seconds: +parts.hour! * 3600 + +parts.minute! * 60 + +parts.second!,
  };
}
