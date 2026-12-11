import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createLoginPlayer, bearer, type TestPlayer } from './helpers/api.js';
import { createTestPool } from './helpers/db.js';
import { createOffer } from './helpers/factories.js';
import { OPENED_EARLIER, webhook } from './helpers/world.js';

// A pretend payment provider that records what the shop asks it.
function startProvider() {
  const requests: Record<string, unknown>[] = [];
  const state = { status: 201 };
  const server: Server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk) => (text += chunk));
    request.on('end', () => {
      requests.push(JSON.parse(text));
      response.statusCode = state.status;
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ sessionId: 's1', payUrl: 'http://localhost:4000/pay/s1' }));
    });
  });
  return new Promise<{ url: string; requests: typeof requests; state: typeof state; close: () => Promise<void> }>((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        requests,
        state,
        close: () => new Promise((done) => server.close(() => done())),
      }),
    ),
  );
}

describe('Checkout (FR-10)', () => {
  const pool = createTestPool(5);
  let provider: Awaited<ReturnType<typeof startProvider>>;
  let ctx: ReturnType<typeof createTestApp>;
  let alice: TestPlayer;
  let bob: TestPlayer;

  beforeAll(async () => {
    provider = await startProvider();
    ctx = createTestApp(pool, {
      PAYMENTS_URL: provider.url,
      WEBHOOK_URL: 'http://shop.internal/api/webhooks/payments',
      WEB_URL: 'http://web.example',
    });
    alice = await createLoginPlayer(pool, ctx.app);
    bob = await createLoginPlayer(pool, ctx.app);
  });
  afterAll(async () => {
    await ctx.app.close();
    await provider.close();
    await pool.end();
  });
  beforeEach(() => {
    provider.requests.length = 0;
    provider.state.status = 201;
  });

  async function reserve(player: TestPlayer, quantity = 2) {
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt: OPENED_EARLIER, priceCents: 1250 });
    const reply = await ctx.app.inject({ method: 'POST', url: '/api/reservations', headers: bearer(player.token), payload: { offerId, quantity } });
    return reply.json().reservation.id as string;
  }
  const checkout = (id: string, token?: string) =>
    ctx.app.inject({ method: 'POST', url: `/api/reservations/${id}/checkout`, headers: token ? bearer(token) : {} });

  it('asks the provider for a session with the right amount and addresses, and returns the pay address', async () => {
    const id = await reserve(alice, 2);
    const reply = await checkout(id, alice.token);
    expect(reply.statusCode).toBe(200);
    expect(reply.json()).toEqual({ payUrl: 'http://localhost:4000/pay/s1' });
    expect(provider.requests).toEqual([
      { reservationId: id, amountCents: 2500, webhookUrl: 'http://shop.internal/api/webhooks/payments', returnUrl: `http://web.example/reservations/${id}` },
    ]);
  });

  it('does not confirm anything: the reservation stays pending and there is no order', async () => {
    const id = await reserve(alice);
    await checkout(id, alice.token);
    const status = await ctx.app.inject({ method: 'GET', url: `/api/reservations/${id}`, headers: bearer(alice.token) });
    expect(status.json().purchaseStatus).toBe('pending');
    expect((await pool.query('SELECT 1 FROM orders WHERE reservation_id = $1', [id])).rowCount).toBe(0);
  });

  it('needs a login; another player gets 404 and the provider is not asked', async () => {
    const id = await reserve(alice);
    expect((await checkout(id)).statusCode).toBe(401);
    expect((await checkout(id, bob.token)).statusCode).toBe(404);
    expect((await checkout('abc', alice.token)).statusCode).toBe(404);
    expect(provider.requests).toEqual([]);
  });

  it('refuses a reservation whose time is over (409), without asking the provider', async () => {
    const id = await reserve(alice);
    ctx.clock.advanceMinutes(5);
    const reply = await checkout(id, alice.token);
    expect(reply.statusCode).toBe(409);
    expect(reply.json().error.code).toBe('reservation_not_active');
    expect(provider.requests).toEqual([]);
    ctx.clock.set('2026-12-11T12:00:00Z');
  });

  it('refuses a reservation that is already paid or failed', async () => {
    const paid = await reserve(alice);
    await ctx.app.inject({ method: 'POST', url: '/api/webhooks/payments', payload: webhook(paid, 'succeeded') });
    expect((await checkout(paid, alice.token)).statusCode).toBe(409);
    const failed = await reserve(alice);
    await ctx.app.inject({ method: 'POST', url: '/api/webhooks/payments', payload: webhook(failed, 'failed') });
    expect((await checkout(failed, alice.token)).statusCode).toBe(409);
  });

  it('when the provider is down or answers with an error, the player gets a clear 502 and the units stay held', async () => {
    const id = await reserve(alice);
    provider.state.status = 500;
    const reply = await checkout(id, alice.token);
    expect(reply.statusCode).toBe(502);
    expect(reply.json().error.code).toBe('payment_unavailable');
    const status = await ctx.app.inject({ method: 'GET', url: `/api/reservations/${id}`, headers: bearer(alice.token) });
    expect(status.json().purchaseStatus).toBe('pending');

    const down = createTestApp(pool, { PAYMENTS_URL: 'http://127.0.0.1:1' });
    const reply2 = await down.app.inject({ method: 'POST', url: `/api/reservations/${id}/checkout`, headers: bearer(alice.token) });
    expect(reply2.statusCode).toBe(502);
    await down.app.close();
  });
});
