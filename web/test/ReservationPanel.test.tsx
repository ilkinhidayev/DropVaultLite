import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReservationPanel } from '../src/components/ReservationPanel';
import { SERVER_NOW, apiError, makeReservation, renderApp, stubFetch } from './helpers';

describe('ReservationPanel', () => {
  describe('with a running clock', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(SERVER_NOW));
    });
    afterEach(() => vi.useRealTimers());

    it('shows "reservation ends in" using the countdown, and counts down', () => {
      renderApp(<ReservationPanel data={makeReservation('pending')} />);
      expect(screen.getByText(/Reservation ends in/)).toBeTruthy();
      expect(screen.getByText('05:00')).toBeTruthy();
      act(() => void vi.advanceTimersByTime(65_000));
      expect(screen.getByText('03:55')).toBeTruthy();
      expect(screen.getByText('Pending')).toBeTruthy();
    });

    it('when the time is up it shows Expired, says the units were released, and disables Pay', () => {
      const onExpired = vi.fn();
      renderApp(<ReservationPanel data={makeReservation('pending')} onExpired={onExpired} />);
      act(() => void vi.advanceTimersByTime(5 * 60_000));
      expect(onExpired).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Expired')).toBeTruthy();
      expect(screen.queryByText(/Reservation ends in/)).toBeNull();
      expect((screen.getByRole('button', { name: 'Pay' }) as HTMLButtonElement).disabled).toBe(true);
    });
  });

  it('Pay asks the server for the pay page and goes there', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    const calls = stubFetch(() => ({ body: { payUrl: 'http://localhost:4000/pay/s1' } }));
    renderApp(<ReservationPanel data={makeReservation('pending', { expiresAt: '2099-01-01T00:00:00.000Z' })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pay' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('http://localhost:4000/pay/s1'));
    expect(calls[0]!.url).toMatch(/\/api\/reservations\/.+\/checkout$/);
    expect(calls[0]!.init!.method).toBe('POST');
  });

  it('shows the server message when the payment cannot be started, and Pay works again', async () => {
    stubFetch(() => apiError(502, 'payment_unavailable', 'The payment provider is not available. Please try again.'));
    renderApp(<ReservationPanel data={makeReservation('pending', { expiresAt: '2099-01-01T00:00:00.000Z' })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pay' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The payment provider is not available. Please try again.');
    expect((screen.getByRole('button', { name: 'Pay' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it.each([
    ['confirmed', 'Confirmed'],
    ['failed', 'Failed'],
    ['expired', 'Expired'],
    ['refund_needed', 'Paid, needs refund'],
  ] as const)('a %s reservation shows "%s", no countdown and no Pay button', (status, label) => {
    renderApp(<ReservationPanel data={makeReservation(status)} />);
    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByText(/Reservation ends in/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pay' })).toBeNull();
  });
});
