/**
 * Which day of the journey each stop falls on: 0 on the day it leaves. A time
 * earlier than the one before means midnight has passed.
 */
export function dayOffsets(stops: (string | number)[][]): number[] {
  let day = 0;
  let last = '';
  return stops.map(([, arrive, depart]) => {
    if (String(arrive) < last) day++;
    const shown = day;
    last = String(arrive);
    // a stop can straddle midnight between arriving and leaving
    if (depart) {
      if (String(depart) < last) day++;
      last = String(depart);
    }
    return shown;
  });
}

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function formatDays(days: string): string {
  if (days === 'Daily') return 'Every day';
  const list = days.split(', ');
  if (list.length === 7) return 'Every day';
  if (list.length === 6) return `Every day except ${WEEK.find((d) => !list.includes(d))}`;
  return days;
}
