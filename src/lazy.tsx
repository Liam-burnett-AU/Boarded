import { tr } from './i18n';
import type { ComponentType, VNode } from 'preact';
import { useEffect, useState } from 'preact/hooks';

const RELOADED = 'boarded:reloaded';

/** A small stand-in for React's lazy and Suspense. */
export function lazy<P extends object = object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let loaded: ComponentType<P> | undefined;
  return function Lazy({ fallback, ...props }: P & { fallback?: VNode }) {
    const [state, setState] = useState<{ view?: ComponentType<P>; failed?: boolean }>({ view: loaded });
    useEffect(() => {
      if (!state.view) {
        load().then(
          (m) => {
            sessionStorage.removeItem(RELOADED);
            setState({ view: (loaded = m.default) });
          },
          () => {
            // usually a newer version has replaced this one: start again, once
            if (navigator.onLine && !sessionStorage.getItem(RELOADED)) {
              sessionStorage.setItem(RELOADED, '1');
              location.reload();
            } else setState({ failed: true });
          },
        );
      }
    }, []);
    if (state.failed) {
      return (
        <div class="offline floating" role="alert">
          <p>{tr("The map could not load. Check your connection.")}</p>
          <button type="button" onClick={() => location.reload()}>
            {tr("Try again")}
          </button>
        </div>
      );
    }
    const View = state.view;
    return View ? <View {...(props as any)} /> : (fallback ?? null);
  };
}
