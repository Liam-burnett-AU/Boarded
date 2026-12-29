/** Says a trip was ended for you, and puts it back if that was wrong. */
import { tr } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import { AUTO_ENDED, watchTrips } from './auto';
import { getOffIndex, type Trip } from './model';
import { tripStore } from './store';

function read(): Trip | null {
  try {
    return JSON.parse(localStorage.getItem(AUTO_ENDED) ?? 'null') as Trip | null;
  } catch {
    return null;
  }
}

export function AutoNotice() {
  const [ended, setEnded] = useState(read);

  useEffect(() => {
    const show = () => setEnded(read());
    window.addEventListener(AUTO_ENDED, show);
    const stop = watchTrips();
    return () => {
      window.removeEventListener(AUTO_ENDED, show);
      stop();
    };
  }, []);

  if (!ended?.calls) return null;
  const close = () => {
    localStorage.removeItem(AUTO_ENDED);
    setEnded(null);
  };
  return (
    <div class="auto" role="status">
      <p>
        <strong>{tr("Trip saved.")}</strong> {tr(" You reached {0}.", ended.calls[getOffIndex(ended)]?.stopName)}
      </p>
      <div class="choices">
        <button type="button" onClick={close}>
          {tr("OK")}
        </button>
        <button
          type="button"
          onClick={() => {
            // saving under the same ID replaces the finished copy
            tripStore.save({ ...ended, stayOn: true }).then(() => {
              close();
              location.hash = '#/trips/onboard';
            });
          }}
        >
          {tr("I’m still on board")}
        </button>
      </div>
    </div>
  );
}
