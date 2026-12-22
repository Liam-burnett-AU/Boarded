/** Queensland Rail Travel trains. Typed in from the published timetable; there is no live feed. */
import { dayOffsets, formatDays } from './days';
import data from './timetables.json';

export const SERVICES = data.services;

const SERVICE_UPDATES = 'https://www.queenslandrailtravel.com.au/service-updates';

function Note() {
  return <p class="note">Timetable times only. No live location yet.</p>;
}

export function LongDistanceList() {
  return (
    <>
      <Note />
      {SERVICES.map((s) => (
        <a class="row service" href={`#/map/long-distance/${s.id}`}>
          <span>
            <strong>{s.name}</strong>
            <span class="secondary">{s.summary}</span>
          </span>
          <span aria-hidden="true">›</span>
        </a>
      ))}
    </>
  );
}

export function LongDistanceService({ id }: { id: string }) {
  const service = SERVICES.find((s) => s.id === id);
  if (!service) return <p class="panel">That service was not found.</p>;
  return (
    <>
      <Note />
      {service.legs.map((leg) => (
        <section class="panel">
          <h2>
            {leg.from} to {leg.to}
          </h2>
          {leg.runs.map((run) => {
            const offsets = dayOffsets(run.stops);
            return (
              <details class="run">
                <summary>
                  <span>
                    <strong>{formatDays(run.days)}</strong>
                    <span class="secondary">
                      Leaves {run.stops[0]![2] || run.stops[0]![1]} · Train {run.train}
                    </span>
                  </span>
                </summary>
                <ol class="stops">
                  {run.stops.map(([name, arrive, depart, booked], i) => (
                    <li>
                      <span>
                        <strong>{name}</strong>
                        {booked ? <span class="secondary">Stops only if booked</span> : null}
                        {offsets[i] ? <span class="secondary">Day {offsets[i]! + 1}</span> : null}
                      </span>
                      <span class="times">
                        <strong class="when">{arrive}</strong>
                        {depart && <span class="secondary">departs {depart}</span>}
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
          Days are the day the train leaves its first station. {data.effective}. Copied on{' '}
          {data.checked}.
        </p>
        <p class="secondary">
          Trains can change for track work and public holidays, so check before you travel.
        </p>
        <p>
          <a href={`${data.source}#page=${service.page}`} target="_blank" rel="noopener">
            Official timetable (PDF)
          </a>
        </p>
        <p>
          <a href={SERVICE_UPDATES} target="_blank" rel="noopener">
            Queensland Rail service updates
          </a>
        </p>
      </section>
    </>
  );
}
