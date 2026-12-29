/** One broken screen must not take the tabs, or the rest of the app, with it. */
import type { ComponentChildren } from 'preact';
import { useErrorBoundary } from 'preact/hooks';

export function Safe({ children }: { children: ComponentChildren }) {
  const [error, reset] = useErrorBoundary((e: unknown) => console.error(e));
  if (!error) return <>{children}</>;
  return (
    <div class="panel" role="alert">
      <p>Something went wrong on this screen. Your trips are safe.</p>
      <button type="button" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
