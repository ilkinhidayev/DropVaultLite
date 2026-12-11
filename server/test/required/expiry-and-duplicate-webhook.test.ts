import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { findOfferById } from '../../src/db/offers.repo.js';
import { SoldOutError } from '../../src/errors.js';
import { createInventoryService } from '../../src/services/inventory.service.js';
import { createWebhookService } from '../../src/services/webhook.service.js';
import { createTestPool } from '../helpers/db.js';
import { FakeClock } from '../helpers/fakeClock.js';
import { createOffer, createPlayers } from '../helpers/factories.js';
import { assertInvariants } from '../helpers/invariants.js';

// A controlled clock and no real waiting: the same result on every run.
describe('Expiry and duplicate webhook (FR-16)', () => {
  const pool = createTestPool(10);
  afterAll(() => pool.end());

  function setup() {
    const clock = new FakeClock('2026-12-11T12:00:00Z');
    const inventory = createInventoryService({ pool, clock, holdMinutes: 5 });
    const webhooks = createWebhookService({ pool, clock, inventory });
    const opensAt = new Date('2026-12-11T11:00:00Z');
    return { clock, inventory, webhooks, opensAt };
  }

  it('an unpaid reservation expires and its units return, with no reserve call and no timer', async () => {
    const { clock, inventory, opensAt } = setup();
    const offerId = await createOffer(pool, { stockTotal: 3, opensAt });
    const [playerA, playerB] = await createPlayers(pool, 2);

    // Player A holds all 3 units. Player B is refused.
    await inventory.reserve(playerA!, offerId, 3);
    await expect(inventory.reserve(playerB!, offerId, 1)).rejects.toBeInstanceOf(SoldOutError);
    expect((await findOfferById(pool, offerId, clock.now()))!.available).toBe(0);

    // Move the clock past the 5-minute window. Nobody reserves, nothing runs.
    clock.advanceMinutes(5);
    clock.advanceMs(1000);
    expect((await findOfferById(pool, offerId, clock.now()))!.available).toBe(3);

    // Any other player can now reserve those units.
    const reservation = await inventory.reserve(playerB!, offerId, 3);
    expect(reservation.status).toBe('active');
    await assertInvariants(pool, offerId);
  });

  it('a webhook delivered twice gives one order, and the units are sold once', async () => {
    const { clock, inventory, webhooks, opensAt } = setup();
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt });
    const [player] = await createPlayers(pool, 1);
    const reservation = await inventory.reserve(player!, offerId, 2);

    const webhook = { eventId: `evt-${randomUUID()}`, reservationId: reservation.id, result: 'succeeded' as const };
    clock.advanceMinutes(1); // paid in time

    expect(await webhooks.handle(webhook)).toBe('confirmed');
    expect(await webhooks.handle(webhook)).toBe('duplicate');

    const orders = await pool.query('SELECT status FROM orders WHERE reservation_id = $1', [reservation.id]);
    expect(orders.rows).toEqual([{ status: 'confirmed' }]);
    const offer = await pool.query('SELECT reserved, sold FROM offers WHERE id = $1', [offerId]);
    expect(offer.rows[0]).toEqual({ reserved: 0, sold: 2 });
    await assertInvariants(pool, offerId);
  });

  it('the same webhook arriving twice at the same moment also gives one order', async () => {
    const { inventory, webhooks, opensAt } = setup();
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt });
    const [player] = await createPlayers(pool, 1);
    const reservation = await inventory.reserve(player!, offerId, 1);

    const webhook = { eventId: `evt-${randomUUID()}`, reservationId: reservation.id, result: 'succeeded' as const };
    const outcomes = await Promise.all([webhooks.handle(webhook), webhooks.handle(webhook)]);

    expect([...outcomes].sort()).toEqual(['confirmed', 'duplicate']);
    const orders = await pool.query('SELECT count(*)::int AS total FROM orders WHERE reservation_id = $1', [
      reservation.id,
    ]);
    expect(orders.rows[0]).toEqual({ total: 1 });
    await assertInvariants(pool, offerId);
  });
});
