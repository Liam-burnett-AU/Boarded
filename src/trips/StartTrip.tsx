/** "I'm on this": saves the trip the moment it starts, so closing the app keeps it. */
import { tr } from '../i18n';
import { useState } from 'preact/hooks';
import { load } from '../map/data';
import { currentDevice, shouldShowInstallGuide } from '../platform';
import type { PlanStops } from '../timetable/planfile';
import { boardTime, localIso, SCHEMA_VERSION, type Call, type Trip, type TripMode } from './model';
import { activeTrip, tripStore } from './store';

export interface Service {
  mode: TripMode;
  routeName: string;
  vehicleLabel: string;
  gtfsTripId: string;
  /** our route ID, for drawing the line on the on board map */
  routeId?: string;
  delaySeconds: number;
  calls: { stopId: string; stopName: string; platform: string; at: number; lat?: number; lon?: number }[];
  /** where the person probably got on */
  from: number;
}

const ZONE = 'Australia/Brisbane';
const INSTALL_SEEN = 'boarded:install-before-trips';

export function StartTrip({ service, label = tr("I’m on this") }: { service: Service; label?: string }) {
  const [step, setStep] = useState<'closed' | 'install' | 'form' | 'busy'>('closed');
  const [on, setOn] = useState(service.from);
  const [off, setOff] = useState(service.calls.length - 1);
  const [problem, setProblem] = useState('');

  const begin = () => {
    setOn(service.from);
    setOff(service.calls.length - 1);
    // Safari and the Home Screen app keep separate storage
    const warn = shouldShowInstallGuide(currentDevice()) && !localStorage.getItem(INSTALL_SEEN);
    setStep(warn ? 'install' : 'form');
  };

  async function save() {
    setStep('busy');
    try {
      if (await activeTrip()) {
        location.hash = '#/trips/onboard';
        return;
      }
      // positions for the distance total; a trip is still worth saving without them
      const places = await load<PlanStops>('plan/stops.json').catch(() => [] as PlanStops);
      const found = new Map(places.map(([id, , lat, lon]) => [id, { lat, lon }]));
      const calls: Call[] = service.calls.map((c) => ({
        stopId: c.stopId,
        stopName: c.stopName,
        platform: c.platform,
        time: localIso(c.at, ZONE),
        lat: c.lat ?? found.get(c.stopId)?.lat ?? 0,
        lon: c.lon ?? found.get(c.stopId)?.lon ?? 0,
      }));
      const board = { ...calls[on]!, time: boardTime(service.calls[on]!.at, service.delaySeconds, Date.now(), ZONE) };
      const trip: Trip = {
        schemaVersion: SCHEMA_VERSION,
        id: crypto.randomUUID(),
        mode: service.mode,
        routeName: service.routeName,
        vehicleLabel: service.vehicleLabel,
        gtfsTripId: service.gtfsTripId,
        serviceDate: board.time.slice(0, 10),
        board,
        alight: null,
        delaySeconds: service.delaySeconds,
        distanceMetres: 0,
        matchConfidence: null,
        confirmedByUser: true,
        calls: calls.slice(on + 1),
        gettingOff: off - on - 1,
        line: calls,
        ...(service.routeId && { routeId: service.routeId }),
      };
      await tripStore.save(trip);
      void navigator.storage?.persist?.();
      location.hash = '#/trips/onboard';
    } catch (error) {
      console.warn(error);
      setProblem(tr("The trip could not be saved on this phone."));
      setStep('form');
    }
  }

  if (service.calls.length < 2) return null;
  if (step === 'closed') {
    return (
      <button type="button" class="wide" onClick={begin}>
        {label}
      </button>
    );
  }
  if (step === 'install') {
    return (
      <div class="panel install">
        <p>
          <strong>{tr("Add Boarded to your Home Screen first.")}</strong> {tr(" Tap Share, then Add to Home Screen. Trips saved in Safari may not show in the installed app.")}
        </p>
        <div class="choices">
          <button
            type="button"
            onClick={() => {
              localStorage.setItem(INSTALL_SEEN, 'yes');
              setStep('form');
            }}
          >
            {tr("Save here anyway")}
          </button>
          <button type="button" onClick={() => setStep('closed')}>
            {tr("Not now")}
          </button>
        </div>
      </div>
    );
  }
  const option = (c: Service['calls'][number], i: number) => (
    <option value={i}>
      {c.stopName}
    </option>
  );
  return (
    <div class="panel picker">
      <label>
        {tr("Got on at")}
        <select
          value={on}
          onChange={(e) => {
            const next = +e.currentTarget.value;
            setOn(next);
            if (off <= next) setOff(service.calls.length - 1);
          }}
        >
          {service.calls.slice(0, -1).map(option)}
        </select>
      </label>
      <label>
        {tr("Getting off at")}
        <select value={off} onChange={(e) => setOff(+e.currentTarget.value)}>
          {service.calls.map((c, i) => (i > on ? option(c, i) : null))}
        </select>
      </label>
      {problem && <p class="note">{problem}</p>}
      <button type="button" class="wide" disabled={step === 'busy'} onClick={save}>
        {tr("Start trip")}
      </button>
      <button type="button" onClick={() => setStep('closed')}>
        {tr("Cancel")}
      </button>
    </div>
  );
}
