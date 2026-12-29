/** Your places, how the app looks, and which language it speaks. */
import { useState } from 'preact/hooks';
import { language, LANGUAGES, setLanguage, tr, type Language } from '../i18n';
import { forgetPlace, PlacePicker, SAVED, savedPlace, savePlace } from '../plan/PlacePicker';
import { savedTheme, setTheme, THEMES, type Theme } from './theme';

const LOOKS: Record<Theme, string> = { dark: 'Dark', light: 'Light', auto: 'Same as phone' };
const ASK: Record<(typeof SAVED)[number], string> = { Home: 'Set your home', Work: 'Set your work', School: 'Set your school' };

export function Settings() {
  const [theme, setChosen] = useState(savedTheme);
  const [, setSaves] = useState(0);
  const saved = () => setSaves((n) => n + 1);

  return (
    <>
      <h2>{tr('Places')}</h2>
      <p class="secondary">{tr('Saved on this phone only. Use them when planning a trip.')}</p>
      {SAVED.map((name) => {
        const place = savedPlace(name);
        return (
          <div class="setting" key={name}>
            <PlacePicker
              label={tr(name)}
              value={place && { ...place, name: 'Saved ✓' }}
              onChange={(next) => {
                savePlace(name, next);
                saved();
              }}
            />
            {place ? (
              <button
                type="button"
                onClick={() => {
                  forgetPlace(name);
                  saved();
                }}
              >
                {tr('Remove')}
              </button>
            ) : (
              <span class="secondary">{tr(ASK[name])}</span>
            )}
          </div>
        );
      })}

      <h2>{tr('Appearance')}</h2>
      <div class="ways" role="group" aria-label={tr('Appearance')}>
        {THEMES.map((t) => (
          <button
            type="button"
            class={t === theme ? 'on' : ''}
            aria-pressed={t === theme}
            onClick={() => {
              setTheme(t);
              setChosen(t);
            }}
          >
            {tr(LOOKS[t])}
          </button>
        ))}
      </div>

      <h2>{tr('Language')}</h2>
      <label class="picker">
        <span class="secondary">{tr('Stop names, routes and TransLink alerts stay in English.')}</span>
        <select
          aria-label={tr('Language')}
          value={language}
          onChange={(e) => setLanguage(e.currentTarget.value as Language)}
        >
          {LANGUAGES.map(([code, name]) => (
            <option value={code}>{name}</option>
          ))}
        </select>
      </label>
    </>
  );
}
