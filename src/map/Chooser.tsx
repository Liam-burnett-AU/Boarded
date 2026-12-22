import { useCounts } from './useLive';

const CHOICES = [
  { name: 'All', detail: 'Everything, grouped until you zoom in' },
  { name: 'Trains', detail: 'Every train on every line', href: '#/map/trains', mode: 'train' },
  { name: 'Buses', detail: 'Pick a route, or see what is near you', href: '#/map/buses', mode: 'bus' },
  { name: 'Ferries', detail: 'CityCats and island ferries', href: '#/map/ferries', mode: 'ferry' },
  { name: 'Trams', detail: 'Gold Coast light rail', href: '#/map/trams', mode: 'tram' },
  { name: 'Long distance', detail: 'Tilt Train, Spirit of Queensland and more', href: '#/map/long-distance' },
];

const LAST = 'boarded:map-choice';

export function Chooser() {
  const { data } = useCounts();
  const last = localStorage.getItem(LAST);
  return (
    <>
      {CHOICES.map(({ name, detail, href, mode }) => {
        const body = (
          <>
            <span>
              <strong>{name}</strong>
              <span class="secondary">{detail}</span>
            </span>
            <span class="secondary">{!href ? 'Coming later' : !mode ? 'Timetable' : data ? `${data[mode as 'train' | 'bus' | 'ferry' | 'tram'] ?? 0} live` : ''}</span>
          </>
        );
        return href ? (
          <a
            class={`choice${last === name ? ' last' : ''}`}
            href={href}
            onClick={() => localStorage.setItem(LAST, name)}
          >
            {body}
          </a>
        ) : (
          <div class="choice off">{body}</div>
        );
      })}
    </>
  );
}
