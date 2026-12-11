/**
 * The one place that tells the time. Services read time only from a Clock and
 * pass it into SQL as a parameter, so tests can control time with a fake clock.
 */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};
