import { formatDuration } from '../format';

/** Display only. The time comes from `useCountdown`. */
export function Countdown({ secondsLeft }: { secondsLeft: number }) {
  return <span className="countdown">{formatDuration(secondsLeft)}</span>;
}
