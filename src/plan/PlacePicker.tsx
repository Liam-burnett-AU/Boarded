import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { lazy } from '../lazy';
import { findPlaces, placeNames } from './data';
import type { Place } from './raptor';

const PickMap = lazy<{ start: Place | undefined; onPick(spot: { lat: number; lon: number }): void }>(
  () => import('./PickMap'),
);

export const SAVED = ['Home', 'Work', 'School'] as const;

export function savedPlace(name: string): Place | null {
  try {
    const found = JSON.parse(localStorage.getItem(`boarded:place:${name}`) ?? 'null') as Place | null;
    return found && Number.isFinite(found.lat) && Number.isFinite(found.lon)
      ? { lat: found.lat, lon: found.lon, name }
      : null;
  } catch {
    return null;
  }
}

export const savePlace = (name: string, p: Place) =>
  localStorage.setItem(`boarded:place:${name}`, JSON.stringify({ name, lat: p.lat, lon: p.lon }));
export const forgetPlace = (name: string) => localStorage.removeItem(`boarded:place:${name}`);

export function myLocation(): Promise<Place> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('no location'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ name: 'My location', lat: coords.latitude, lon: coords.longitude }),
      reject,
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  });
}

interface Props {
  label: string;
  value: Place | null;
  onChange(place: Place): void;
}

export function PlacePicker({ label, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [onMap, setOnMap] = useState(false);
  const [text, setText] = useState('');
  const [all, setAll] = useState<Place[]>();
  const [problem, setProblem] = useState('');
  const [, setSaves] = useState(0);

  useEffect(() => {
    if (open && !all) {
      placeNames().then(setAll, () => setProblem(tr("Stops could not be loaded. Check your connection.")));
    }
  }, [open]);

  const choose = (place: Place) => {
    onChange(place);
    setOpen(false);
    setOnMap(false);
    setText('');
    setProblem('');
  };

  if (!open) {
    return (
      <button type="button" class="place" onClick={() => setOpen(true)}>
        <span class="secondary">{label}</span>
        <strong>{(value && tr(value.name)) ?? tr("Choose a place")}</strong>
      </button>
    );
  }

  const id = `place-${label}`;
  // a spot with no name of its own can be kept for next time
  const unsaved = value && (value.name === 'My location' || value.name === 'Spot on the map');
  return (
    <section class="panel picker">
      <label class="secondary" for={id}>
        {tr("{0}: stop or station", label)}
      </label>
      <input id={id} type="search" autocomplete="off" value={text} onInput={(e) => setText(e.currentTarget.value)} />
      {problem && <p class="note">{problem}</p>}
      <ul class="departures">
        {findPlaces(all ?? [], text).map((p) => (
          <li key={p.name}>
            <button type="button" onClick={() => choose(p)}>
              <span aria-hidden="true">●</span>
              <span>{p.name}</span>
              <span aria-hidden="true">›</span>
            </button>
          </li>
        ))}
      </ul>
      <div class="choices">
        <button
          type="button"
          onClick={() => myLocation().then(choose, () => setProblem(tr("Your location is not available.")))}
        >
          {tr("My location")}
        </button>
        <button type="button" onClick={() => setOnMap(!onMap)}>
          {tr("Choose on map")}
        </button>
        {SAVED.map((name) => {
          const saved = savedPlace(name);
          if (saved) {
            return (
              <button type="button" onClick={() => choose(saved)}>
                {name}
              </button>
            );
          }
          return unsaved ? (
            <button
              type="button"
              onClick={() => {
                savePlace(name, value);
                choose({ ...value, name });
                setSaves((n) => n + 1);
              }}
            >
              {tr("Save as {0}", name)}
            </button>
          ) : null;
        })}
        {SAVED.filter((n) => value?.name === n).map((name) => (
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem(`boarded:place:${name}`);
              choose({ ...value!, name: 'Spot on the map' });
            }}
          >
            {tr("Forget {0}", name)}
          </button>
        ))}
        <button type="button" onClick={() => setOpen(false)}>
          {tr("Cancel")}
        </button>
      </div>
      {onMap && (
        <PickMap start={value ?? undefined} onPick={(spot) => choose({ name: 'Spot on the map', ...spot })} />
      )}
    </section>
  );
}
