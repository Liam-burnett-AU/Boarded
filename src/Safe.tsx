/** One broken screen must not take the tabs, or the rest of the app, with it. */
import { tr } from './i18n';
import type { ComponentChildren } from 'preact';
import { useErrorBoundary } from 'preact/hooks';

export function Safe({ children }: { children: ComponentChildren }) {
  const [error, reset] = useErrorBoundary((e: unknown) => console.error(e));
  if (!error) return <>{children}</>;
  return (
    <div class="panel" role="alert">
      <p>{tr("Something went wrong on this screen. Your trips are safe.")}</p>
      <button type="button" onClick={reset}>
        {tr("Try again")}
      </button>
    </div>
  );
}
