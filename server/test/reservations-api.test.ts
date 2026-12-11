import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, createLoginPlayer, bearer, type TestPlayer } from './helpers/api.js';
import { createTestPool } from './helpers/db.js';
import { createOffer } from './helpers/factories.js';
import { assertInvariants } from './helpers/invariants.js';
import { OPENED_EARLIER } from './helpers/world.js';

describe('Reservations API (FR-6, FR-7, FR-8, FR-9)', () => {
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

  const reserve = (token: string | null, payload: unknown) =>
    app.inject({ method: 'POST', url: '/api/reservations', headers: token ? bearer(token) : {}, payload: payload as object });

  it('reserves and answers 201 with the reservation, its status, expiry and serverNow', async () => {
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt: OPENED_EARLIER });
    const reply = await reserve(alice.token, { offerId, quantity: 2 });
    expect(reply.statusCode).toBe(201);
    const body = reply.json();
    expect(body.reservation).toMatchObject({ offerId, quantity: 2, status: 'active' });
    expect(body.purchaseStatus).toBe('pending');
    expect(body.reservation.expiresAt).toBe('2026-12-11T12:05:00.000Z');
    expect(body.serverNow).toBe('2026-12-11T12:00:00.000Z');
    await assertInvariants(pool, offerId);
  });

  it('the player is the one of the token; a playerId in the body is ignored', async () => {
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt: OPENED_EARLIER });
    const reply = await reserve(alice.token, { offerId, quantity: 1, playerId: bob.id });
    const { rows } = await pool.query('SELECT player_id FROM reservations WHERE id = $1', [reply.json().reservation.id]);
    expect(rows[0].player_id).toBe(alice.id);
  });

  it('needs a login', async () => {
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt: OPENED_EARLIER });
    expect((await reserve(null, { offerId, quantity: 1 })).statusCode).toBe(401);
    expect((await reserve('made-up', { offerId, quantity: 1 })).statusCode).toBe(401);
  });

  it.each([0, 4, 1.5, '2', null])('quantity %j is a 400 invalid_quantity', async (quantity) => {
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt: OPENED_EARLIER });
    const reply = await reserve(alice.token, { offerId, quantity });
    expect(reply.statusCode).toBe(400);
    expect(reply.json().error.code).toBe('invalid_quantity');
  });

  it('a missing or malformed offer id is a 400', async () => {
    expect((await reserve(alice.token, { quantity: 1 })).statusCode).toBe(400);
    expect((await reserve(alice.token, { offerId: 'abc', quantity: 1 })).statusCode).toBe(400);
    expect((await reserve(alice.token, undefined)).statusCode).toBe(400);
  });

  it('an unknown offer is a 404', async () => {
    const reply = await reserve(alice.token, { offerId: '11111111-1111-4111-8111-111111111111', quantity: 1 });
    expect(reply.statusCode).toBe(404);
  });

  it('a drop that is not open yet is a 409 not_open', async () => {
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt: new Date('2026-12-11T12:30:00Z') });
    const reply = await reserve(alice.token, { offerId, quantity: 1 });
    expect(reply.statusCode).toBe(409);
    expect(reply.json().error.code).toBe('not_open');
  });

  it('a drop with no units left is a 409 sold_out, and changes nothing', async () => {
    const offerId = await createOffer(pool, { stockTotal: 1, opensAt: OPENED_EARLIER });
    expect((await reserve(alice.token, { offerId, quantity: 1 })).statusCode).toBe(201);
    const reply = await reserve(bob.token, { offerId, quantity: 1 });
    expect(reply.statusCode).toBe(409);
    expect(reply.json().error.code).toBe('sold_out');
    await assertInvariants(pool, offerId);
  });

  it('the owner reads the reservation; another player gets 404; no login gets 401', async () => {
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt: OPENED_EARLIER });
    const id = (await reserve(alice.token, { offerId, quantity: 1 })).json().reservation.id;
    const own = await app.inject({ method: 'GET', url: `/api/reservations/${id}`, headers: bearer(alice.token) });
    expect(own.statusCode).toBe(200);
    expect(own.json().purchaseStatus).toBe('pending');
    expect((await app.inject({ method: 'GET', url: `/api/reservations/${id}`, headers: bearer(bob.token) })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/api/reservations/${id}` })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/reservations/abc', headers: bearer(alice.token) })).statusCode).toBe(404);
  });

  it('after the hold time the reservation reads as expired, even though nothing released it', async () => {
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt: OPENED_EARLIER });
    const id = (await reserve(alice.token, { offerId, quantity: 1 })).json().reservation.id;
    clock.advanceMinutes(5);
    const reply = await app.inject({ method: 'GET', url: `/api/reservations/${id}`, headers: bearer(alice.token) });
    expect(reply.json().purchaseStatus).toBe('expired');
    expect(reply.json().reservation.status).toBe('expired');
    clock.set('2026-12-11T12:00:00Z');
  });
});
