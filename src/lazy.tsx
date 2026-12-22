import type { ComponentType, VNode } from 'preact';
import { useEffect, useState } from 'preact/hooks';

/** A small stand-in for React's lazy and Suspense. */
export function lazy(load: () => Promise<{ default: ComponentType }>) {
  let loaded: ComponentType | undefined;
  return function Lazy({ fallback }: { fallback?: VNode }) {
    const [state, setState] = useState<{ view?: ComponentType; failed?: boolean }>({ view: loaded });
    useEffect(() => {
      if (!state.view) {
        load().then(
          (m) => setState({ view: (loaded = m.default) }),
          () => setState({ failed: true }),
        );
      }
    }, []);
    if (state.failed) return <p class="offline">The map could not load. Check your connection.</p>;
    const View = state.view;
    return View ? <View /> : (fallback ?? null);
  };
}
