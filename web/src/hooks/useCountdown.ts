import { useEffect, useMemo, useRef, useState } from 'react';

export interface Countdown {
  /** Whole seconds left, never below 0. */
  secondsLeft: number;
  /** True when the target time has been reached. */
  done: boolean;
}

/**
 * The one countdown hook. It is used for "opens in" and for "reservation ends in".
 *
 * The device clock can be wrong, so the time comes from the server: `serverNowIso` is the
 * server's time when the data was loaded, and the difference to this device's clock is
 * remembered and applied on every tick. `onDone` is called once, when the countdown
 * reaches zero while it is on screen (not when the target was already in the past).
 */
export function useCountdown(targetIso: string, serverNowIso: string, onDone?: () => void): Countdown {
  const target = Date.parse(targetIso);
  // server time minus device time, measured when the data arrived
  const offsetMs = useMemo(() => Date.parse(serverNowIso) - Date.now(), [serverNowIso]);
  const remainingMs = () => target - (Date.now() + offsetMs);

  const [, setTick] = useState(0);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const firedFor = useRef<number | null>(null);

  useEffect(() => {
    if (remainingMs() <= 0) return;
    const timer = setInterval(() => {
      setTick((tick) => tick + 1);
      if (remainingMs() <= 0) {
        clearInterval(timer);
        if (firedFor.current !== target) {
          firedFor.current = target;
          onDoneRef.current?.();
        }
      }
    }, 1000);
    return () => clearInterval(timer);
    // remainingMs is built from target and offsetMs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, offsetMs]);

  const left = remainingMs();
  return { secondsLeft: Math.max(0, Math.ceil(left / 1000)), done: left <= 0 };
}
