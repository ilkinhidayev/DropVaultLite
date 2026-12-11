import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildPaymentsApp } from '../src/app.js';

const RESERVATION = '5b0c1d2e-3f40-4a51-8b62-7c73d84e95f0';

// A pretend shop: records the webhooks it receives, and can be told to fail.
function startShop() {
  const received: { eventId: string; reservationId: string; result: string }[] = [];
  const state = { status: 200 };
  const server: Server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk) => (text += chunk));
    request.on('end', () => {
      if (state.status === 200) received.push(JSON.parse(text));
      response.statusCode = state.status;
      response.end('{}');
    });
  });
  return new Promise<{ url: string; received: typeof received; state: typeof state; close: () => Promise<void> }>((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`,
        received,
        state,
        close: () => new Promise((done) => server.close(() => done())),
      }),
    ),
  );
}

describe('Mock payment provider (FR-10)', () => {
  const app = buildPaymentsApp({ publicUrl: 'http://pay.example' });
  let shop: Awaited<ReturnType<typeof startShop>>;
  beforeAll(async () => {
    shop = await startShop();
  });
  afterAll(async () => {
    await app.close();
    await shop.close();
  });
  beforeEach(() => {
    shop.received.length = 0;
    shop.state.status = 200;
  });

  async function newSession() {
    const reply = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { reservationId: RESERVATION, amountCents: 1500, webhookUrl: shop.url, returnUrl: 'http://shop.example/reservations/x' },
    });
    return reply;
  }
  const idOf = (payUrl: string) => payUrl.split('/pay/')[1]!;

  it('creates a session and gives the pay page address', async () => {
    const reply = await newSession();
    expect(reply.statusCode).toBe(201);
    expect(reply.json().payUrl).toBe(`http://pay.example/pay/${reply.json().sessionId}`);
  });

  it.each([{}, { reservationId: 'x', amountCents: 5, webhookUrl: 'http://a.b', returnUrl: 'http://a.b' }, { reservationId: RESERVATION, amountCents: 0, webhookUrl: 'http://a.b', returnUrl: 'http://a.b' }])(
    'refuses a bad session request %j',
    async (payload) => {
      expect((await app.inject({ method: 'POST', url: '/sessions', payload })).statusCode).toBe(400);
    },
  );

  it('shows a pay page with the amount and the Pay and Fail buttons', async () => {
    const id = (await newSession()).json().sessionId;
    const page = await app.inject({ method: 'GET', url: `/pay/${id}` });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.body).toContain('$15.00');
    expect(page.body).toContain(`/pay/${id}/succeed`);
    expect(page.body).toContain(`/pay/${id}/fail`);
  });

  it('an unknown payment is a 404', async () => {
    expect((await app.inject({ method: 'GET', url: '/pay/nope' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/pay/nope/succeed' })).statusCode).toBe(404);
  });

  it('Pay sends a "succeeded" webhook to the shop, then sends the browser back', async () => {
    const id = (await newSession()).json().sessionId;
    const reply = await app.inject({ method: 'POST', url: `/pay/${id}/succeed` });
    expect(reply.statusCode).toBe(303);
    expect(reply.headers.location).toBe('http://shop.example/reservations/x');
    expect(shop.received).toEqual([{ eventId: expect.stringMatching(/^evt_/), reservationId: RESERVATION, result: 'succeeded' }]);
  });

  it('Fail sends a "failed" webhook', async () => {
    const id = (await newSession()).json().sessionId;
    await app.inject({ method: 'POST', url: `/pay/${id}/fail` });
    expect(shop.received.map((hook) => hook.result)).toEqual(['failed']);
  });

  it('every outcome gets its own event id', async () => {
    const a = (await newSession()).json().sessionId;
    const b = (await newSession()).json().sessionId;
    await app.inject({ method: 'POST', url: `/pay/${a}/succeed` });
    await app.inject({ method: 'POST', url: `/pay/${b}/succeed` });
    expect(new Set(shop.received.map((hook) => hook.eventId)).size).toBe(2);
  });

  it('resend sends the same webhook again with the same event id', async () => {
    const id = (await newSession()).json().sessionId;
    await app.inject({ method: 'POST', url: `/pay/${id}/succeed` });
    const again = await app.inject({ method: 'POST', url: `/sessions/${id}/resend` });
    expect(again.json().resent).toBe(true);
    expect(shop.received).toHaveLength(2);
    expect(shop.received[1]).toEqual(shop.received[0]);
    const page = await app.inject({ method: 'POST', url: `/pay/${id}/resend` });
    expect(page.statusCode).toBe(200);
    expect(shop.received).toHaveLength(3);
    expect(shop.received[2]).toEqual(shop.received[0]);
  });

  it('resend before any payment is a 409', async () => {
    const id = (await newSession()).json().sessionId;
    expect((await app.inject({ method: 'POST', url: `/sessions/${id}/resend` })).statusCode).toBe(409);
    expect(shop.received).toEqual([]);
  });

  it('if the shop cannot be reached or answers with an error, the player is told and not sent back', async () => {
    const id = (await newSession()).json().sessionId;
    shop.state.status = 500;
    const reply = await app.inject({ method: 'POST', url: `/pay/${id}/succeed` });
    expect(reply.statusCode).toBe(502);
    expect(reply.headers.location).toBeUndefined();
    expect(idOf(`x/pay/${id}`)).toBe(id);
  });
});
