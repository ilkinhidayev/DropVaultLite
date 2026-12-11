import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, createLoginPlayer, bearer, type TestPlayer } from './helpers/api.js';
import { createTestPool } from './helpers/db.js';
import { createOffer } from './helpers/factories.js';
import { OPENED_EARLIER, webhook } from './helpers/world.js';

describe('My purchases API (FR-14)', () => {
  const pool = createTestPool(5);
  const { app, clock } = createTestApp(pool);
  let alice: TestPlayer;
  let bob: TestPlayer;
  afterAll(async () => {
    await app.close();
    await pool.end();
  });
  beforeAll(async () => {
    alice = await createLoginPlayer(pool, app);
    bob = await createLoginPlayer(pool, app);
  });

  const reserve = async (player: TestPlayer, offerId: string, quantity = 1) =>
    (await app.inject({ method: 'POST', url: '/api/reservations', headers: bearer(player.token), payload: { offerId, quantity } })).json().reservation.id as string;
  const pay = (reservationId: string, result: 'succeeded' | 'failed') =>
    app.inject({ method: 'POST', url: '/api/webhooks/payments', payload: webhook(reservationId, result) });
  const purchases = async (player: TestPlayer, query = '') =>
    (await app.inject({ method: 'GET', url: `/api/purchases${query}`, headers: bearer(player.token) })).json().purchases as { id: string; offerName: string; quantity: number; status: string; createdAt: string }[];

  it('needs a login', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/purchases' })).statusCode).toBe(401);
  });

  it('shows a player only their own purchases, whatever the request says', async () => {
    const offerId = await createOffer(pool, { stockTotal: 10, opensAt: OPENED_EARLIER, name: 'Privacy offer' });
    const aliceId = await reserve(alice, offerId);
    const bobId = await reserve(bob, offerId, 2);

    const mine = await purchases(alice);
    expect(mine.map((p) => p.id)).toEqual([aliceId]);
    expect((await purchases(bob)).map((p) => p.id)).toEqual([bobId]);

    // Neither a query parameter nor a header can select another player.
    expect((await purchases(alice, `?playerId=${bob.id}`)).map((p) => p.id)).toEqual([aliceId]);
    const withHeader = await app.inject({ method: 'GET', url: '/api/purchases', headers: { ...bearer(alice.token), 'x-player-id': bob.id } });
    expect(withHeader.json().purchases.map((p: { id: string }) => p.id)).toEqual([aliceId]);
  });

  it('shows offer, quantity, time and status', async () => {
    const offerId = await createOffer(pool, { stockTotal: 10, opensAt: OPENED_EARLIER, name: 'Row offer' });
    const player = await createLoginPlayer(pool, app);
    await reserve(player, offerId, 3);
    expect(await purchases(player)).toEqual([
      expect.objectContaining({ offerName: 'Row offer', quantity: 3, status: 'pending', createdAt: '2026-12-11T12:00:00.000Z' }),
    ]);
  });

  it('shows every status: pending, confirmed, failed, expired and paid-needs-refund; newest first', async () => {
    const player = await createLoginPlayer(pool, app);
    const offerId = await createOffer(pool, { stockTotal: 10, opensAt: OPENED_EARLIER });
    const small = await createOffer(pool, { stockTotal: 1, opensAt: OPENED_EARLIER });
    const other = await createLoginPlayer(pool, app);

    const confirmed = await reserve(player, offerId);
    await pay(confirmed, 'succeeded');
    clock.advanceMs(1000);
    const failed = await reserve(player, offerId);
    await pay(failed, 'failed');
    clock.advanceMs(1000);
    const expired = await reserve(player, offerId);
    clock.advanceMs(1000);
    const refund = await reserve(player, small);
    clock.advanceMinutes(6); // the hold on `expired` and `refund` is over
    await reserve(other, small); // someone else takes the single unit
    await pay(refund, 'succeeded'); // late, and the unit is gone
    clock.advanceMs(1000);
    const pending = await reserve(player, offerId);

    const rows = await purchases(player);
    expect(rows.map((p) => [p.id, p.status])).toEqual([
      [pending, 'pending'],
      [refund, 'refund_needed'],
      [expired, 'expired'],
      [failed, 'failed'],
      [confirmed, 'confirmed'],
    ]);
    clock.set('2026-12-11T12:00:00Z');
  });
});
