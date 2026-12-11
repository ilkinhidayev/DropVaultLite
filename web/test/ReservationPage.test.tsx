import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ReservationPage } from '../src/pages/ReservationPage';
import { ID, apiError, makeReservation, renderApp, stubFetch } from './helpers';

const open = () => renderApp(<ReservationPage />, { route: `/reservations/${ID}`, path: '/reservations/:id' });
const FAR = { expiresAt: '2099-01-01T00:00:00.000Z' };

describe('ReservationPage', () => {
  it('shows what the server says: pending stays pending, the page never confirms by itself', async () => {
    stubFetch(() => ({ body: makeReservation('pending', FAR) }));
    open();
    expect(await screen.findByText('Pending')).toBeTruthy();
    expect(screen.queryByText('Confirmed')).toBeNull();
    expect(screen.getByRole('button', { name: 'Pay' })).toBeTruthy();
  });

  it('after the pay page, keeps asking the server and shows the new status when the webhook has arrived', async () => {
    let asked = 0;
    stubFetch(() => ({ body: makeReservation(++asked < 2 ? 'pending' : 'confirmed', FAR) }));
    open();
    expect(await screen.findByText('Pending')).toBeTruthy();
    expect(await screen.findByText('Confirmed', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pay' })).toBeNull();
  });

  it.each([
    ['failed', 'Failed'],
    ['expired', 'Expired'],
    ['refund_needed', 'Paid, needs refund'],
  ] as const)('shows %s as "%s"', async (status, label) => {
    stubFetch(() => ({ body: makeReservation(status) }));
    open();
    expect(await screen.findByText(label)).toBeTruthy();
  });

  it('stops asking once the status is final', async () => {
    const calls = stubFetch(() => ({ body: makeReservation('confirmed') }));
    open();
    await screen.findByText('Confirmed');
    const count = calls.length;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(calls.length).toBe(count);
  });

  it('asks for this reservation with the id from the address', async () => {
    const calls = stubFetch(() => ({ body: makeReservation('pending', FAR) }));
    open();
    await screen.findByText('Pending');
    expect(calls[0]!.url).toBe(`/api/reservations/${ID}`);
  });

  it('shows the server message when the reservation is not found (for example it belongs to someone else)', async () => {
    stubFetch(() => apiError(404, 'not_found', 'Reservation not found.'));
    open();
    expect((await screen.findByRole('alert')).textContent).toBe('Reservation not found.');
    await waitFor(() => expect(screen.getByRole('link', { name: 'Back to offers' })).toBeTruthy());
  });
});
