import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { tokenStore } from '../src/api/client';
import { ReserveForm } from '../src/components/ReserveForm';
import { ID, apiError, makeOffer, makeReservation, renderApp, stubFetch } from './helpers';

const player = { id: ID, username: 'alice', displayName: 'Alice' };
const meAnd = (handler: (url: string) => ReturnType<Parameters<typeof stubFetch>[0]>) =>
  stubFetch((url, init) => (url === '/api/me' ? { body: { player } } : handler(url)));

async function openLoggedIn(offer = makeOffer()) {
  tokenStore.set('tok');
  renderApp(<ReserveForm offer={offer} />, { route: '/', path: '/' });
  return screen.findByRole('button', { name: 'Reserve' });
}

describe('ReserveForm', () => {
  it('asks a visitor to log in instead of showing the reserve button', async () => {
    stubFetch(() => undefined);
    renderApp(<ReserveForm offer={makeOffer()} />);
    expect(screen.getByRole('link', { name: 'Log in' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reserve' })).toBeNull();
  });

  it('lets the player pick 1 to 3 units, no more', async () => {
    meAnd(() => undefined);
    await openLoggedIn(makeOffer({ available: 10 }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['1', '2', '3']);
  });

  it('never offers more units than are left', async () => {
    meAnd(() => undefined);
    await openLoggedIn(makeOffer({ available: 2 }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['1', '2']);
  });

  it('reserves the chosen quantity for this offer', async () => {
    const calls = meAnd((url) => (url === '/api/reservations' ? { status: 201, body: makeReservation('pending') } : undefined));
    const button = await openLoggedIn();
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '3' } });
    fireEvent.click(button);
    await waitFor(() => expect(calls.some((c) => c.url === '/api/reservations')).toBe(true));
    const call = calls.find((c) => c.url === '/api/reservations')!;
    expect(JSON.parse(call.init!.body as string)).toEqual({ offerId: ID, quantity: 3 });
  });

  it.each([
    ['sold_out', 'Sold out. No units are left.'],
    ['not_open', 'This drop is not open yet.'],
  ])('shows the "%s" error clearly on the card', async (code, message) => {
    meAnd((url) => (url === '/api/reservations' ? apiError(409, code, message) : undefined));
    const button = await openLoggedIn();
    fireEvent.click(button);
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.getByRole('button', { name: 'Reserve' })).toBeTruthy();
  });
});
