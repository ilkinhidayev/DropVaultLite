import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createTestPool } from './helpers/db.js';
import { createOffer, createPlayers } from './helpers/factories.js';
import { assertInvariants } from './helpers/invariants.js';
import { OPENED_EARLIER, createWorld, webhook } from './helpers/world.js';

// Webhook rules (FR-11 to FR-13, DECISIONS.md decision 3).
describe('Webhook rules', () => {
  const pool = createTestPool(10);
  afterAll(() => pool.end());

  async function setup(stock = 5, quantity = 2) {
    const world = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: stock, opensAt: OPENED_EARLIER, priceCents: 300 });
    const [player] = await createPlayers(pool, 1);
    const reservation = await world.inventory.reserve(player!, offerId, quantity);
    return { ...world, offerId, player: player!, reservation };
  }

  const counters = async (offerId: string) =>
    (await pool.query<{ reserved: number; sold: number }>('SELECT reserved, sold FROM offers WHERE id = $1', [offerId])).rows[0]!;
  const orderOf = async (reservationId: string) =>
    (await pool.query<{ status: string; amount_cents: number }>('SELECT status, amount_cents FROM orders WHERE reservation_id = $1', [reservationId])).rows;
  const statusOf = async (reservationId: string) =>
    (await pool.query<{ status: string }>('SELECT status FROM reservations WHERE id = $1', [reservationId])).rows[0]!.status;

  it('paid in time: reservation confirmed, units move from reserved to sold, order confirmed', async () => {
    const { webhooks, reservation, offerId, clock } = await setup();
    clock.advanceMinutes(2);
    expect(await webhooks.handle(webhook(reservation.id, 'succeeded'))).toBe('confirmed');
    expect(await statusOf(reservation.id)).toBe('confirmed');
    expect(await counters(offerId)).toEqual({ reserved: 0, sold: 2 });
    expect(await orderOf(reservation.id)).toEqual([{ status: 'confirmed', amount_cents: 600 }]);
    await assertInvariants(pool, offerId);
  });

  it('a failed payment releases the units at once and fails the reservation', async () => {
    const { webhooks, reservation, offerId } = await setup();
    expect(await webhooks.handle(webhook(reservation.id, 'failed'))).toBe('failed');
    expect(await statusOf(reservation.id)).toBe('failed');
    expect(await counters(offerId)).toEqual({ reserved: 0, sold: 0 });
    expect(await orderOf(reservation.id)).toEqual([]);
    await assertInvariants(pool, offerId);
  });

  it('first final result wins: succeeded then failed is ignored', async () => {
    const { webhooks, reservation, offerId } = await setup();
    await webhooks.handle(webhook(reservation.id, 'succeeded'));
    expect(await webhooks.handle(webhook(reservation.id, 'failed'))).toBe('ignored');
    expect(await statusOf(reservation.id)).toBe('confirmed');
    expect(await counters(offerId)).toEqual({ reserved: 0, sold: 2 });
    await assertInvariants(pool, offerId);
  });

  it('first final result wins: failed then succeeded is ignored', async () => {
    const { webhooks, reservation, offerId } = await setup();
    await webhooks.handle(webhook(reservation.id, 'failed'));
    expect(await webhooks.handle(webhook(reservation.id, 'succeeded'))).toBe('ignored');
    expect(await statusOf(reservation.id)).toBe('failed');
    expect(await orderOf(reservation.id)).toEqual([]);
    expect(await counters(offerId)).toEqual({ reserved: 0, sold: 0 });
    await assertInvariants(pool, offerId);
  });

  it('the same event id twice is a duplicate; a new event id for the same reservation still gives one order', async () => {
    const { webhooks, reservation, offerId } = await setup();
    const first = webhook(reservation.id, 'succeeded', `evt-${randomUUID()}`);
    expect(await webhooks.handle(first)).toBe('confirmed');
    expect(await webhooks.handle(first)).toBe('duplicate');
    expect(await webhooks.handle(webhook(reservation.id, 'succeeded', `evt-${randomUUID()}`))).toBe('ignored');
    expect(await orderOf(reservation.id)).toHaveLength(1);
    expect(await counters(offerId)).toEqual({ reserved: 0, sold: 2 });
  });

  it('a webhook for an unknown reservation is ignored and harms nothing', async () => {
    const { webhooks } = await setup();
    expect(await webhooks.handle(webhook('11111111-1111-4111-8111-111111111111', 'succeeded'))).toBe('ignored');
  });

  it('active but past its time counts as expired when the webhook arrives', async () => {
    const { webhooks, reservation, offerId, clock } = await setup(5, 2);
    clock.advanceMinutes(6); // nobody has touched the offer, so the row is still "active"
    expect(await statusOf(reservation.id)).toBe('active');
    expect(await webhooks.handle(webhook(reservation.id, 'succeeded'))).toBe('late_confirmed');
    expect(await statusOf(reservation.id)).toBe('expired');
    await assertInvariants(pool, offerId);
  });

  it('a late payment with the units still free: order confirmed, units sold', async () => {
    const { webhooks, reservation, offerId, clock } = await setup(5, 2);
    clock.advanceMinutes(10);
    expect(await webhooks.handle(webhook(reservation.id, 'succeeded'))).toBe('late_confirmed');
    expect(await orderOf(reservation.id)).toEqual([{ status: 'confirmed', amount_cents: 600 }]);
    expect(await counters(offerId)).toEqual({ reserved: 0, sold: 2 });
    await assertInvariants(pool, offerId);
  });

  it('a late payment after someone else took the units: "paid, needs refund", stock untouched', async () => {
    const { webhooks, inventory, reservation, offerId, clock } = await setup(2, 2);
    clock.advanceMinutes(6);
    const [other] = await createPlayers(pool, 1);
    await inventory.reserve(other!, offerId, 2);

    expect(await webhooks.handle(webhook(reservation.id, 'succeeded'))).toBe('refund_needed');
    expect(await orderOf(reservation.id)).toEqual([{ status: 'refund_needed', amount_cents: 600 }]);
    expect(await counters(offerId)).toEqual({ reserved: 2, sold: 0 });
    await assertInvariants(pool, offerId);
  });

  it('a second late payment with a new event id does not create a second order', async () => {
    const { webhooks, reservation, offerId, clock } = await setup(5, 1);
    clock.advanceMinutes(10);
    expect(await webhooks.handle(webhook(reservation.id, 'succeeded'))).toBe('late_confirmed');
    expect(await webhooks.handle(webhook(reservation.id, 'succeeded'))).toBe('ignored');
    expect(await orderOf(reservation.id)).toHaveLength(1);
    expect(await counters(offerId)).toEqual({ reserved: 0, sold: 1 });
  });

  it('a failed result before expiry blocks a later "succeeded" after expiry', async () => {
    const { webhooks, reservation, offerId, clock } = await setup(5, 1);
    await webhooks.handle(webhook(reservation.id, 'failed'));
    clock.advanceMinutes(10);
    expect(await webhooks.handle(webhook(reservation.id, 'succeeded'))).toBe('ignored');
    expect(await orderOf(reservation.id)).toEqual([]);
    await assertInvariants(pool, offerId);
  });

  it('two late payments racing for the last unit: one confirmed, one needs a refund', async () => {
    const world = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: 1, opensAt: OPENED_EARLIER });
    const [a, b] = await createPlayers(pool, 2);
    const first = await world.inventory.reserve(a!, offerId, 1);
    world.clock.advanceMinutes(6);
    const second = await world.inventory.reserve(b!, offerId, 1); // takes the unit back
    world.clock.advanceMinutes(6); // both holds are now over
    const outcomes = await Promise.all([
      world.webhooks.handle(webhook(first.id, 'succeeded')),
      world.webhooks.handle(webhook(second.id, 'succeeded')),
    ]);
    expect(outcomes.filter((o) => o === 'late_confirmed')).toHaveLength(1);
    expect(outcomes.filter((o) => o === 'refund_needed')).toHaveLength(1);
    await assertInvariants(pool, offerId);
  });

  it('many duplicates at once still give one order', async () => {
    const { webhooks, reservation, offerId } = await setup(5, 1);
    const same = webhook(reservation.id, 'succeeded', `evt-${randomUUID()}`);
    const outcomes = await Promise.all(Array.from({ length: 20 }, () => webhooks.handle(same)));
    expect(outcomes.filter((o) => o === 'confirmed')).toHaveLength(1);
    expect(outcomes.filter((o) => o === 'duplicate')).toHaveLength(19);
    expect(await orderOf(reservation.id)).toHaveLength(1);
    await assertInvariants(pool, offerId);
  });
});
