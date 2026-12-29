import { tr } from '../i18n';
import { useCounts } from './useLive';

const CHOICES = [
  { name: tr("All"), detail: tr("Everything, grouped until you zoom in") },
  { name: tr("Trains"), detail: tr("Every train on every line"), href: '#/map/trains', mode: 'train' },
  { name: tr("Buses"), detail: tr("Pick a route, or see what is near you"), href: '#/map/buses', mode: 'bus' },
  { name: tr("Ferries"), detail: tr("CityCats and island ferries"), href: '#/map/ferries', mode: 'ferry' },
  { name: tr("Trams"), detail: tr("Gold Coast light rail"), href: '#/map/trams', mode: 'tram' },
  { name: tr("Long distance"), detail: tr("Tilt Train, Spirit of Queensland and more"), href: '#/map/long-distance' },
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
            <span class="secondary">{!href ? tr("Coming soon") : !mode ? tr("Timetable") : data ? tr('{0} live', data[mode as 'train' | 'bus' | 'ferry' | 'tram'] ?? 0) : ''}</span>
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
