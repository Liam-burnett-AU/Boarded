/** Writing a trip in by hand, such as on a long distance train. */
import { tr } from '../i18n';
import { useState } from 'preact/hooks';
import { localNow } from '../timetable/time';
import { localIso, MODE_NAMES, MODES, SCHEMA_VERSION, type End, type TripMode } from './model';
import { tripStore } from './store';

const ZONE = 'Australia/Brisbane';

export function AddTrip() {
  const today = localNow(ZONE).date;
  const [mode, setMode] = useState<TripMode>('train');
  const [form, setForm] = useState({
    route: '', from: '', to: '',
    date: `${today.slice(0, 4)}-${today.slice(4, 6)}-${today.slice(6)}`, on: '', off: '',
  });
  const [problem, setProblem] = useState('');

  const field = (key: keyof typeof form, label: string, type: 'text' | 'date' | 'time' = 'text') => (
    <label>
      {label}
      <input type={type as 'text'} value={form[key]} onInput={(e) => setForm({ ...form, [key]: e.currentTarget.value })} />
    </label>
  );

  async function save(event: Event) {
    event.preventDefault();
    if (Object.values(form).some((v) => !v.trim())) return setProblem(tr("Fill in every box."));
    // Queensland has no daylight saving; a second region will need its own zone here
    const on = Date.parse(`${form.date}T${form.on}:00+10:00`);
    let off = Date.parse(`${form.date}T${form.off}:00+10:00`);
    if (off < on) off += 86_400_000;
    const end = (name: string, at: number): End => ({
      stopId: '', stopName: name.trim(), platform: '', time: localIso(at, ZONE), lat: 0, lon: 0,
    });
    try {
      await tripStore.save({
        schemaVersion: SCHEMA_VERSION,
        id: crypto.randomUUID(),
        mode,
        routeName: form.route.trim(),
        vehicleLabel: '',
        gtfsTripId: '',
        serviceDate: form.date,
        board: end(form.from, on),
        alight: end(form.to, off),
        delaySeconds: 0,
        distanceMetres: 0,
        matchConfidence: null,
        confirmedByUser: true,
      });
      void navigator.storage?.persist?.();
      location.hash = '#/trips';
    } catch (error) {
      console.warn(error);
      setProblem(tr("The trip could not be saved on this phone."));
    }
  }

  return (
    <form class="panel picker" onSubmit={save}>
      <label>
        {tr("Type")}
        <select value={mode} onChange={(e) => setMode(e.currentTarget.value as TripMode)}>
          {MODES.map((m) => (
            <option value={m}>{tr(MODE_NAMES[m])}</option>
          ))}
        </select>
      </label>
      {field('route', tr("Route or service"))}
      {field('from', tr("Got on at"))}
      {field('to', tr("Got off at"))}
      {field('date', tr("Date"), 'date')}
      {field('on', tr("Time you got on"), 'time')}
      {field('off', tr("Time you got off"), 'time')}
      {problem && <p class="note">{problem}</p>}
      <button type="submit" class="wide">
        {tr("Save trip")}
      </button>
    </form>
  );
}
