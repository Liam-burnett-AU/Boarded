/** One departure, as in the mockups: badge, destination, how it is running, minutes. */
import { delayText } from '../live/motion';
import { formatClock, localNow } from '../timetable/time';
import { ZONE, type Departure } from './useDepartures';

export function status(d: Departure): { text: string; late: boolean } {
  const parts: string[] = [];
  if (d.delay !== null) parts.push(delayText(d.delay));
  else if (d.vehicle) {
    parts.push(d.away === null ? 'On its way' : d.away === 0 ? 'Arriving' : `${d.away} stop${d.away === 1 ? '' : 's'} away`);
  } else parts.push('Timetable only');
  if (d.platform) parts.push(`platform ${d.platform}`);
  return { text: parts.join(', '), late: (d.delay ?? 0) >= 60 };
}

export function When({ d }: { d: Departure }) {
  const minutes = Math.round((d.expected - localNow(ZONE).seconds) / 60);
  // far off, a clock time is easier to read than a count
  if (minutes >= 60) return <strong class="mins">{formatClock(d.expected)}</strong>;
  return minutes <= 0 ? (
    <strong class="mins">Due</strong>
  ) : (
    <span class="mins">
      <strong>{minutes}</strong> min
    </span>
  );
}

export function RowBody({ d }: { d: Departure }) {
  const { text, late } = status(d);
  return (
    <>
      <strong class="badge">{d.badge}</strong>
      <span class="where">
        <strong>{d.headsign.replace(/ station$/i, '')}</strong>
        <span class={late ? 'note' : 'secondary'}>{text}</span>
      </span>
      <When d={d} />
    </>
  );
}
