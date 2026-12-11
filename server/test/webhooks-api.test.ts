import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createTestApp, createLoginPlayer, bearer } from './helpers/api.js';
import { createTestPool } from './helpers/db.js';
import { createOffer } from './helpers/factories.js';
import { assertInvariants } from './helpers/invariants.js';
import { OPENED_EARLIER, webhook } from './helpers/world.js';

describe('Webhook route (FR-11, FR-12)', () => {
  const pool = createTestPool(5);
  const { app } = createTestApp(pool);
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  const post = (payload: unknown) => app.inject({ method: 'POST', url: '/api/webhooks/payments', payload: payload as object });

  async function reservation() {
    const player = await createLoginPlayer(pool, app);
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt: OPENED_EARLIER });
    const reply = await app.inject({ method: 'POST', url: '/api/reservations', headers: bearer(player.token), payload: { offerId, quantity: 1 } });
    return { id: reply.json().reservation.id as string, offerId, player };
  }

  it('confirms a purchase, with no login, and answers 200', async () => {
    const { id, offerId, player } = await reservation();
    const reply = await post(webhook(id, 'succeeded'));
    expect(reply.statusCode).toBe(200);
    expect(reply.json()).toEqual({ outcome: 'confirmed' });
    const mine = await app.inject({ method: 'GET', url: '/api/purchases', headers: bearer(player.token) });
    expect(mine.json().purchases[0].status).toBe('confirmed');
    await assertInvariants(pool, offerId);
  });

  it('the same webhook again is a 200 duplicate and changes nothing', async () => {
    const { id, offerId } = await reservation();
    const body = webhook(id, 'succeeded', `evt-${randomUUID()}`);
    await post(body);
    const again = await post(body);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual({ outcome: 'duplicate' });
    expect((await pool.query('SELECT 1 FROM orders WHERE reservation_id = $1', [id])).rowCount).toBe(1);
    await assertInvariants(pool, offerId);
  });

  it('a failed payment frees the units', async () => {
    const { id, offerId } = await reservation();
    expect((await post(webhook(id, 'failed'))).json()).toEqual({ outcome: 'failed' });
    expect((await pool.query('SELECT reserved FROM offers WHERE id = $1', [offerId])).rows[0].reserved).toBe(0);
  });

  it('a webhook for an unknown reservation is a 200 ignored', async () => {
    const reply = await post(webhook('11111111-1111-4111-8111-111111111111', 'succeeded'));
    expect(reply.statusCode).toBe(200);
    expect(reply.json()).toEqual({ outcome: 'ignored' });
  });

  it.each([
    {},
    { eventId: 'x' },
    { eventId: 'x', reservationId: 'not-a-uuid', result: 'succeeded' },
    { eventId: 'x', reservationId: '11111111-1111-4111-8111-111111111111', result: 'maybe' },
    { eventId: '', reservationId: '11111111-1111-4111-8111-111111111111', result: 'succeeded' },
  ])('an invalid body %j is a 400', async (payload) => {
    const reply = await post(payload);
    expect(reply.statusCode).toBe(400);
    expect(reply.json().error.code).toBe('invalid_request');
  });

  it('the browser cannot confirm: reading or paying the reservation page does not change the order', async () => {
    const { id, player } = await reservation();
    await app.inject({ method: 'GET', url: `/api/reservations/${id}`, headers: bearer(player.token) });
    const status = (await app.inject({ method: 'GET', url: `/api/reservations/${id}`, headers: bearer(player.token) })).json().purchaseStatus;
    expect(status).toBe('pending');
    expect((await pool.query('SELECT 1 FROM orders WHERE reservation_id = $1', [id])).rowCount).toBe(0);
  });
});
