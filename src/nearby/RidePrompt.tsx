/** The home screen's view of the guess that started when the app opened. */
import { tr } from '../i18n';
import { lineName } from '../live/lines';
import { useGuess } from '../guess/session';

export function RidePrompt() {
  const { phase, result, data } = useGuess();
  const best = result?.found[0];
  // only speak up unprompted when you are moving and something matches
  const likely = phase === 'done' && result && result.verdict !== 'weak' && best && data.samples.length > 0 ? best : null;
  const name = likely
    ? likely.candidate.mode === 'train'
      ? tr("the {0} train", lineName(likely.seen.latest.routeId))
      : likely.candidate.mode === 'ferry'
        ? likely.seen.latest.label
        : `the ${likely.number} ${likely.candidate.mode}`
    : null;
  return (
    <a class="ride-prompt" href="#/guess">
      <strong>
        {name
          ? tr("Looks like you are on {0}", name)
          : phase === 'watching' || phase === 'thinking'
            ? tr("Checking what you are on…")
            : tr("On board something?")}
      </strong>
      <span>{tr("Check ›")}</span>
    </a>
  );
}
