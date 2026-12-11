import { afterAll, describe, expect, it } from 'vitest';
import { findOfferById } from '../src/db/offers.repo.js';
import { SoldOutError } from '../src/errors.js';
import { createTestPool } from './helpers/db.js';
import { createOffer, createPlayers } from './helpers/factories.js';
import { assertInvariants } from './helpers/invariants.js';
import { OPENED_EARLIER, createWorld } from './helpers/world.js';

// Extra checks for lazy expiry (FR-8), on top of the required test.
describe('Expiry details', () => {
  const pool = createTestPool(5);
  afterAll(() => pool.end());

  it('one millisecond before the end the units are still held; at the end they are free', async () => {
    const { inventory, clock } = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: 2, opensAt: OPENED_EARLIER });
    const [a, b] = await createPlayers(pool, 2);
    await inventory.reserve(a!, offerId, 2);

    clock.advanceMs(5 * 60_000 - 1);
    expect((await findOfferById(pool, offerId, clock.now()))!.available).toBe(0);
    await expect(inventory.reserve(b!, offerId, 1)).rejects.toBeInstanceOf(SoldOutError);

    clock.advanceMs(1);
    expect((await findOfferById(pool, offerId, clock.now()))!.available).toBe(2);
  });

  it('one reserve releases every overdue hold of the offer and the counters stay right', async () => {
    const { inventory, clock } = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: 6, opensAt: OPENED_EARLIER });
    const [a, b, c, d] = await createPlayers(pool, 4);
    await inventory.reserve(a!, offerId, 1);
    await inventory.reserve(b!, offerId, 2);
    await inventory.reserve(c!, offerId, 3);

    clock.advanceMinutes(6);
    await inventory.reserve(d!, offerId, 1);

    const statuses = await pool.query<{ status: string; total: number }>(
      `SELECT status, count(*)::int AS total FROM reservations WHERE offer_id = $1 GROUP BY status`,
      [offerId],
    );
    expect(Object.fromEntries(statuses.rows.map((row) => [row.status, row.total]))).toEqual({ expired: 3, active: 1 });
    await assertInvariants(pool, offerId);
  });

  it('a hold made after another expired lasts its own full time', async () => {
    const { inventory, clock } = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: 1, opensAt: OPENED_EARLIER });
    const [a, b] = await createPlayers(pool, 2);
    await inventory.reserve(a!, offerId, 1);
    clock.advanceMinutes(5);
    const second = await inventory.reserve(b!, offerId, 1);
    expect(second.expiresAt.getTime()).toBe(clock.now().getTime() + 5 * 60_000);
  });

  it('available units on a read never go below zero or above the stock', async () => {
    const { inventory, clock } = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: 4, opensAt: OPENED_EARLIER });
    const [a] = await createPlayers(pool, 1);
    await inventory.reserve(a!, offerId, 3);
    for (const minutes of [0, 2, 5, 9]) {
      clock.set(new Date(new Date('2026-12-11T12:00:00Z').getTime() + minutes * 60_000));
      const { available } = (await findOfferById(pool, offerId, clock.now()))!;
      expect(available).toBeGreaterThanOrEqual(0);
      expect(available).toBeLessThanOrEqual(4);
    }
  });
});
