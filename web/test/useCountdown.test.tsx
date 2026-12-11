import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountdown } from '../src/hooks/useCountdown';

const NOW = new Date('2026-12-11T12:00:00.000Z');

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  const tick = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));

  it('counts down every second', () => {
    const { result } = renderHook(() => useCountdown('2026-12-11T12:00:10.000Z', NOW.toISOString()));
    expect(result.current).toEqual({ secondsLeft: 10, done: false });
    tick(1);
    expect(result.current.secondsLeft).toBe(9);
    tick(4);
    expect(result.current.secondsLeft).toBe(5);
  });

  it('uses the server time, so a wrong device clock does not matter', () => {
    // This device thinks it is 12:00, but the server says it is 11:00. The target is 11:00:30 (server time).
    const { result } = renderHook(() => useCountdown('2026-12-11T11:00:30.000Z', '2026-12-11T11:00:00.000Z'));
    expect(result.current.secondsLeft).toBe(30);
    tick(10);
    expect(result.current.secondsLeft).toBe(20);
  });

  it('calls onDone once when it reaches zero, and never goes below zero', () => {
    const onDone = vi.fn();
    const { result } = renderHook(() => useCountdown('2026-12-11T12:00:03.000Z', NOW.toISOString(), onDone));
    tick(2);
    expect(onDone).not.toHaveBeenCalled();
    tick(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(result.current).toEqual({ secondsLeft: 0, done: true });
    tick(30);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(result.current.secondsLeft).toBe(0);
  });

  it('a target that is already in the past is done at once and does not call onDone', () => {
    const onDone = vi.fn();
    const { result } = renderHook(() => useCountdown('2026-12-11T11:00:00.000Z', NOW.toISOString(), onDone));
    expect(result.current).toEqual({ secondsLeft: 0, done: true });
    tick(5);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('works the same for an opening time and for a reservation end', () => {
    const opening = renderHook(() => useCountdown('2026-12-11T12:02:00.000Z', NOW.toISOString()));
    const reservationEnd = renderHook(() => useCountdown('2026-12-11T12:05:00.000Z', NOW.toISOString()));
    tick(60);
    expect(opening.result.current.secondsLeft).toBe(60);
    expect(reservationEnd.result.current.secondsLeft).toBe(240);
    tick(60);
    expect(opening.result.current.done).toBe(true);
    expect(reservationEnd.result.current.secondsLeft).toBe(180);
  });

  it('starts again from fresh server time when new data arrives', () => {
    let serverNow = NOW.toISOString();
    const { result, rerender } = renderHook(() => useCountdown('2026-12-11T12:01:00.000Z', serverNow));
    tick(10);
    expect(result.current.secondsLeft).toBe(50);
    // This device thinks it is 12:00:10, but the server's new data says it is 12:00:30.
    serverNow = '2026-12-11T12:00:30.000Z';
    rerender();
    expect(result.current.secondsLeft).toBe(30);
  });
});
