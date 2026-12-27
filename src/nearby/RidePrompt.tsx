/** The home screen's view of the guess that started when the app opened. */
import { lineName } from '../live/lines';
import { useGuess } from '../guess/session';

export function RidePrompt() {
  const { phase, result, data } = useGuess();
  const best = result?.found[0];
  // only speak up unprompted when you are moving and something matches
  const likely = phase === 'done' && result && result.verdict !== 'weak' && best && data.samples.length > 0 ? best : null;
  const name = likely
    ? likely.candidate.mode === 'train'
      ? `the ${lineName(likely.seen.latest.routeId)} train`
      : likely.candidate.mode === 'ferry'
        ? likely.seen.latest.label
        : `the ${likely.number} ${likely.candidate.mode}`
    : null;
  return (
    <a class="ride-prompt" href="#/guess">
      <strong>
        {name
          ? `Looks like you are on ${name}`
          : phase === 'watching' || phase === 'thinking'
            ? 'Checking what you are on…'
            : 'On board something?'}
      </strong>
      <span>Check ›</span>
    </a>
  );
}
