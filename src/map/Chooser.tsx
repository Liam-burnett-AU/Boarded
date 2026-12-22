import { useTrains } from './useTrains';

const CHOICES = [
  { name: 'All', detail: 'Everything, grouped until you zoom in' },
  { name: 'Trains', detail: 'Every train on every line', href: '#/map/trains' },
  { name: 'Buses', detail: 'Pick a route, or see what is near you' },
  { name: 'Ferries', detail: 'CityCats and island ferries' },
  { name: 'Trams', detail: 'Gold Coast light rail' },
  { name: 'Long distance', detail: 'Tilt Train, Spirit of Queensland and more' },
];

const LAST = 'boarded:map-choice';

export function Chooser() {
  const { data } = useTrains();
  const last = localStorage.getItem(LAST);
  return (
    <>
      {CHOICES.map(({ name, detail, href }) => {
        const body = (
          <>
            <span>
              <strong>{name}</strong>
              <span class="secondary">{detail}</span>
            </span>
            <span class="secondary">{!href ? 'Coming later' : data ? `${data.vehicles.length} live` : ''}</span>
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
