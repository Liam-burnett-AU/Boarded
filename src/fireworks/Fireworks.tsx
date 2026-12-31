/** New Year's Eve 2026: where the fireworks are, when, and how to get there. */
import { tr } from '../i18n';
import { useState } from 'preact/hooks';
import { lazy } from '../lazy';
import { arriveBy, GO, showTime, type Go } from './plan';
import type { Venue } from './FireworksMap';
import areas from './shows.json';

const FireworksMap = lazy<{ venues: Venue[]; onVenue(place: string): void }>(() => import('./FireworksMap'));
const CHOSEN = 'boarded:fireworks';

export function Fireworks() {
  const [name, setName] = useState(() => localStorage.getItem(CHOSEN) ?? areas[0]!.name);
  const area = areas.find((a) => a.name === name) ?? areas[0]!;

  const go = (place: Go) => {
    sessionStorage.setItem(GO, JSON.stringify(place));
    location.hash = '#/search';
  };

  return (
    <>
      <p class="panel note">
        {tr("Thursday 31 December 2026. Most times and places are from council websites; some are from event guides. Map pins are approximate, so check with the organiser before you go.")}
      </p>
      <label class="picker">
        {tr("Where")}
        <select
          value={area.name}
          onChange={(e) => {
            setName(e.currentTarget.value);
            localStorage.setItem(CHOSEN, e.currentTarget.value);
          }}
        >
          {areas.map((a) => (
            <option value={a.name}>{tr(a.name)}</option>
          ))}
        </select>
      </label>
      <FireworksMap
        venues={area.shows.flatMap((s) => (s.lat === undefined ? [] : [{ place: s.place, lat: s.lat, lon: s.lon! }]))}
        onVenue={(place) => document.getElementById(`show-${place}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}
        fallback={<p class="secondary">{tr('Loading the map…')}</p>}
      />
      {area.shows.map((s) => (
        <section class="panel planned" key={s.place} id={`show-${s.place}`}>
          <strong>{s.place}</strong>
          <strong class="show-times">{s.times.map((t) => tr(showTime(t))).join(` ${tr('and')} `)}</strong>
          {'note' in s && <span class="secondary">{tr(s.note!)}</span>}
          {s.lat !== undefined && (
            <div class="choices">
              {s.times.map((time) => (
                <button
                  type="button"
                  onClick={() => go({ name: s.place, lat: s.lat!, lon: s.lon!, by: arriveBy(time) })}
                >
                  {tr("Get me there for {0}", tr(showTime(time)).replace('Midnight', 'midnight'))}
                </button>
              ))}
            </div>
          )}
        </section>
      ))}
      <section class="panel">
        <h2>{tr("Public transport")}</h2>
        {area.transport.length ? (
          <ul>
            {area.transport.map((line) => (
              <li>{tr(line)}</li>
            ))}
          </ul>
        ) : (
          <p>{tr("No special New Year’s Eve services were found for this area.")}</p>
        )}
        <p class="secondary">
          {tr("The trip planner uses the normal timetable, so it may not show extra services or road closures. Plan your way home before you leave.")}
        </p>
        <p>
          <a href="https://translink.com.au" target="_blank" rel="noopener">
            {tr("Check TransLink")}
          </a>
          {area.source.length > 0 && (
            <>
              {' · '}
              <a href={area.source[1]} target="_blank" rel="noopener">
                {tr("Source: {0}", area.source[0])}
              </a>
            </>
          )}
        </p>
      </section>
    </>
  );
}
