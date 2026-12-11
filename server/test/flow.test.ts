import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPaymentsApp } from '../../payments/src/app.js';
import { createTestApp, createLoginPlayer, bearer, type TestPlayer } from './helpers/api.js';
import { createTestPool } from './helpers/db.js';
import { createOffer } from './helpers/factories.js';
import { assertInvariants } from './helpers/invariants.js';
import { OPENED_EARLIER } from './helpers/world.js';

// The whole purchase over real HTTP: shop API <-> mock payment provider. Only the browser is played by the test.
describe('Full purchase flow (FR-6 to FR-13)', () => {
  const pool = createTestPool(10);
  let shop: ReturnType<typeof createTestApp>;
  let payments: ReturnType<typeof buildPaymentsApp>;
  let player: TestPlayer;

  beforeAll(async () => {
    payments = buildPaymentsApp({ publicUrl: 'http://placeholder' });
    await payments.listen({ port: 0, host: '127.0.0.1' });
    const paymentsUrl = `http://127.0.0.1:${(payments.server.address() as AddressInfo).port}`;

    // Start the shop first on a free port, because the provider must know where to send the webhook.
    const probe = createTestApp(pool);
    await probe.app.listen({ port: 0, host: '127.0.0.1' });
    const shopPort = (probe.app.server.address() as AddressInfo).port;
    await probe.app.close();

    shop = createTestApp(pool, {
      PAYMENTS_URL: paymentsUrl,
      WEBHOOK_URL: `http://127.0.0.1:${shopPort}/api/webhooks/payments`,
      WEB_URL: 'http://web.example',
    });
    await shop.app.listen({ port: shopPort, host: '127.0.0.1' });
    player = await createLoginPlayer(pool, shop.app);
  });
  afterAll(async () => {
    await shop.app.close();
    await payments.close();
    await pool.end();
  });

  const api = (method: 'GET' | 'POST', url: string, token = player.token, payload?: object) =>
    shop.app.inject({ method, url, headers: bearer(token), payload });

  async function reserveAndCheckout(quantity = 1, stock = 5) {
    const offerId = await createOffer(pool, { stockTotal: stock, opensAt: OPENED_EARLIER, priceCents: 700 });
    const reservationId = (await api('POST', '/api/reservations', player.token, { offerId, quantity })).json().reservation.id as string;
    const { payUrl } = (await api('POST', `/api/reservations/${reservationId}/checkout`)).json();
    // The pay address is built from PUBLIC_URL (what the browser uses); here we reach the same service directly.
    const direct = payUrl.replace('http://placeholder', `http://127.0.0.1:${(payments.server.address() as AddressInfo).port}`);
    return { offerId, reservationId, direct };
  }
  const browserPost = (url: string) => fetch(url, { method: 'POST', redirect: 'manual' });
  const status = async (id: string) => (await api('GET', `/api/reservations/${id}`)).json().purchaseStatus as string;

  it('reserve, checkout, pay: the player comes back to the shop and the purchase is confirmed by the webhook', async () => {
    const { offerId, reservationId, direct } = await reserveAndCheckout(2);
    expect(await status(reservationId)).toBe('pending');

    // Opening the pay page changes nothing.
    expect((await fetch(direct)).status).toBe(200);
    expect(await status(reservationId)).toBe('pending');

    const back = await browserPost(`${direct}/succeed`);
    expect(back.status).toBe(303);
    expect(back.headers.get('location')).toBe(`http://web.example/reservations/${reservationId}`);
    expect(await status(reservationId)).toBe('confirmed');
    const offer = await pool.query('SELECT reserved, sold FROM offers WHERE id = $1', [offerId]);
    expect(offer.rows[0]).toEqual({ reserved: 0, sold: 2 });
    await assertInvariants(pool, offerId);
  });

  it('the provider sends the same webhook again: still one order', async () => {
    const { offerId, reservationId, direct } = await reserveAndCheckout();
    await browserPost(`${direct}/succeed`);
    const sessionId = direct.split('/pay/')[1];
    const base = direct.split('/pay/')[0];
    for (let i = 0; i < 3; i++) expect((await fetch(`${base}/sessions/${sessionId}/resend`, { method: 'POST' })).status).toBe(200);
    expect((await pool.query('SELECT 1 FROM orders WHERE reservation_id = $1', [reservationId])).rowCount).toBe(1);
    expect(await status(reservationId)).toBe('confirmed');
    await assertInvariants(pool, offerId);
  });

  it('a failed payment: the reservation fails and the units are free again', async () => {
    const { offerId, reservationId, direct } = await reserveAndCheckout(2, 2);
    await browserPost(`${direct}/fail`);
    expect(await status(reservationId)).toBe('failed');
    const offer = await shop.app.inject({ method: 'GET', url: `/api/offers/${offerId}` });
    expect(offer.json().offer.available).toBe(2);
    await assertInvariants(pool, offerId);
  });

  it('paying after the time is over, units still free: the purchase is confirmed', async () => {
    const { offerId, reservationId, direct } = await reserveAndCheckout(1);
    shop.clock.advanceMinutes(6);
    await browserPost(`${direct}/succeed`);
    expect(await status(reservationId)).toBe('confirmed');
    await assertInvariants(pool, offerId);
    shop.clock.set('2026-12-11T12:00:00Z');
  });

  it('paying after the time is over, units taken by someone else: "paid, needs refund"', async () => {
    const { offerId, reservationId, direct } = await reserveAndCheckout(1, 1);
    shop.clock.advanceMinutes(6);
    const buyer = await createLoginPlayer(pool, shop.app);
    expect((await api('POST', '/api/reservations', buyer.token, { offerId, quantity: 1 })).statusCode).toBe(201);
    await browserPost(`${direct}/succeed`);
    expect(await status(reservationId)).toBe('refund_needed');
    await assertInvariants(pool, offerId);
    shop.clock.set('2026-12-11T12:00:00Z');
  });
});
