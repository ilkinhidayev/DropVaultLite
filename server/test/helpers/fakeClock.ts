import type { Clock } from '../../src/clock.js';

/** A clock that only moves when the test says so. No real waiting. */
export class FakeClock implements Clock {
  private time: number;

  constructor(start: Date | string) {
    this.time = new Date(start).getTime();
  }

  now(): Date {
    return new Date(this.time);
  }

  advanceMs(ms: number): void {
    this.time += ms;
  }

  advanceMinutes(minutes: number): void {
    this.advanceMs(minutes * 60_000);
  }

  set(time: Date | string): void {
    this.time = new Date(time).getTime();
  }
}
