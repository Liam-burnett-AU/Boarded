import type { ComponentType, VNode } from 'preact';
import { useEffect, useState } from 'preact/hooks';

/** A small stand-in for React's lazy and Suspense. */
export function lazy<P extends object = object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let loaded: ComponentType<P> | undefined;
  return function Lazy({ fallback, ...props }: P & { fallback?: VNode }) {
    const [state, setState] = useState<{ view?: ComponentType<P>; failed?: boolean }>({ view: loaded });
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
    return View ? <View {...(props as any)} /> : (fallback ?? null);
  };
}
