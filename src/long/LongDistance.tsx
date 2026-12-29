/** Queensland Rail Travel trains. Typed in from the published timetable; there is no live feed. */
import { tr } from '../i18n';
import { lazy } from '../lazy';
import { dayOffsets, formatDays } from './days';
import { LINES } from './lines';
import data from './timetables.json';

export const SERVICES = data.services;

const LongMap = lazy<{ service?: string | undefined }>(() => import('./LongMap'));
const mapLoading = <p class="secondary">{tr("Loading the map…")}</p>;

/** Colour bars for a service's lines, shown beside its name so the map has a key. */
function Key({ service, named }: { service: string; named?: boolean }) {
  return (
    <span class="keys">
      {LINES.filter((l) => l.service === service).map((l) => (
        <span>
          <span class="swatch" style={{ background: l.colour }} aria-hidden="true" />
          {named ? l.name : null}
        </span>
      ))}
    </span>
  );
}

const SERVICE_UPDATES = 'https://www.queenslandrailtravel.com.au/service-updates';

function Note() {
  return <p class="note">{tr("Timetable times only. No live location yet.")}</p>;
}

export function LongDistanceList() {
  return (
    <>
      <Note />
      <LongMap fallback={mapLoading} />
      {SERVICES.map((s) => (
        <a class="row service" href={`#/map/long-distance/${s.id}`}>
          <span>
            <strong>{s.name}</strong>
            <span class="secondary">{s.summary}</span>
            <Key service={s.id} named={s.id === 'tilt-train'} />
          </span>
          <span aria-hidden="true">›</span>
        </a>
      ))}
    </>
  );
}

export function LongDistanceService({ id }: { id: string }) {
  const service = SERVICES.find((s) => s.id === id);
  if (!service) return <p class="panel">{tr("That service was not found.")}</p>;
  return (
    <>
      <Note />
      <LongMap key={id} service={id} fallback={mapLoading} />
      <Key service={id} named />
      {service.legs.map((leg) => (
        <section class="panel">
          <h2>
            {tr("{0} to {1}", leg.from, leg.to)}
          </h2>
          {leg.runs.map((run) => {
            const offsets = dayOffsets(run.stops);
            return (
              <details class="run">
                <summary>
                  <span>
                    <strong>{formatDays(run.days)}</strong>
                    <span class="secondary">
                      {tr("Leaves {0} · Train {1}", run.stops[0]![2] || run.stops[0]![1], run.train)}
                    </span>
                  </span>
                </summary>
                <ol class="stops">
                  {run.stops.map(([name, arrive, depart, booked], i) => (
                    <li>
                      <span>
                        <strong>{name}</strong>
                        {booked ? <span class="secondary">{tr("Stops only if booked")}</span> : null}
                        {offsets[i] ? <span class="secondary">{tr("Day {0}", offsets[i]! + 1)}</span> : null}
                      </span>
                      <span class="times">
                        <strong class="when">{arrive}</strong>
                        {depart && <span class="secondary">{tr("departs {0}", depart)}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              </details>
            );
          })}
        </section>
      ))}
      <section class="panel">
        <p class="secondary">
          {tr("Days are the day the train leaves its first station. {0}. Copied on {1}.", data.effective, data.checked)}
        </p>
        <p class="secondary">
          {tr("Trains can change for track work and public holidays, so check before you travel.")}
        </p>
        <p>
          <a href={`${data.source}#page=${service.page}`} target="_blank" rel="noopener">
            {tr("Official timetable (PDF)")}
          </a>
        </p>
        <p>
          <a href={SERVICE_UPDATES} target="_blank" rel="noopener">
            {tr("Queensland Rail service updates")}
          </a>
        </p>
      </section>
    </>
  );
}
