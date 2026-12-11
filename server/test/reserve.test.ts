import { afterAll, describe, expect, it } from 'vitest';
import { InvalidQuantityError, NotFoundError, NotOpenError, SoldOutError } from '../src/errors.js';
import { createTestPool } from './helpers/db.js';
import { createOffer, createPlayers } from './helpers/factories.js';
import { assertInvariants } from './helpers/invariants.js';
import { OPENED_EARLIER, createWorld } from './helpers/world.js';

describe('Reserve rules (FR-6, FR-9)', () => {
  const pool = createTestPool(10);
  afterAll(() => pool.end());

  it.each([0, 4, 1.5, -1, Number.NaN])('refuses the quantity %s', async (quantity) => {
    const { inventory } = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: 10, opensAt: OPENED_EARLIER });
    const [player] = await createPlayers(pool, 1);
    await expect(inventory.reserve(player!, offerId, quantity)).rejects.toBeInstanceOf(InvalidQuantityError);
    await assertInvariants(pool, offerId);
  });

  it.each([1, 2, 3])('takes exactly %s unit(s) from stock', async (quantity) => {
    const { inventory } = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: 10, opensAt: OPENED_EARLIER });
    const [player] = await createPlayers(pool, 1);
    const reservation = await inventory.reserve(player!, offerId, quantity);
    expect(reservation.quantity).toBe(quantity);
    const { rows } = await pool.query('SELECT reserved FROM offers WHERE id = $1', [offerId]);
    expect(rows[0].reserved).toBe(quantity);
    await assertInvariants(pool, offerId);
  });

  it('the hold lasts HOLD_MINUTES from the moment of reserving, set once', async () => {
    const { inventory, clock } = createWorld(pool, 7);
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt: OPENED_EARLIER });
    const [player] = await createPlayers(pool, 1);
    const reservation = await inventory.reserve(player!, offerId, 1);
    expect(reservation.createdAt).toEqual(clock.now());
    expect(reservation.expiresAt.getTime() - reservation.createdAt.getTime()).toBe(7 * 60_000);
  });

  it('refuses before the drop opens, allows at the exact opening time', async () => {
    const { inventory, clock } = createWorld(pool);
    const opensAt = new Date(clock.now().getTime() + 60_000);
    const offerId = await createOffer(pool, { stockTotal: 5, opensAt });
    const [player] = await createPlayers(pool, 1);

    await expect(inventory.reserve(player!, offerId, 1)).rejects.toBeInstanceOf(NotOpenError);
    clock.advanceMs(59_999);
    await expect(inventory.reserve(player!, offerId, 1)).rejects.toBeInstanceOf(NotOpenError);
    clock.advanceMs(1);
    await expect(inventory.reserve(player!, offerId, 1)).resolves.toMatchObject({ status: 'active' });
    await assertInvariants(pool, offerId);
  });

  it('is all or nothing: asking for 3 when 2 are left takes nothing', async () => {
    const { inventory } = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: 2, opensAt: OPENED_EARLIER });
    const [player] = await createPlayers(pool, 1);
    await expect(inventory.reserve(player!, offerId, 3)).rejects.toBeInstanceOf(SoldOutError);
    const { rows } = await pool.query('SELECT reserved FROM offers WHERE id = $1', [offerId]);
    expect(rows[0].reserved).toBe(0);
    await expect(inventory.reserve(player!, offerId, 2)).resolves.toBeTruthy();
  });

  it('says sold_out when the units are gone, and the last unit can be taken', async () => {
    const { inventory } = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: 3, opensAt: OPENED_EARLIER });
    const [a, b, c] = await createPlayers(pool, 3);
    await inventory.reserve(a!, offerId, 2);
    await inventory.reserve(b!, offerId, 1);
    await expect(inventory.reserve(c!, offerId, 1)).rejects.toBeInstanceOf(SoldOutError);
    await assertInvariants(pool, offerId);
  });

  it('an unknown offer is not found', async () => {
    const { inventory } = createWorld(pool);
    const [player] = await createPlayers(pool, 1);
    await expect(inventory.reserve(player!, '11111111-1111-4111-8111-111111111111', 1)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('mixed quantities in parallel never oversell', async () => {
    const { inventory } = createWorld(pool);
    const offerId = await createOffer(pool, { stockTotal: 25, opensAt: OPENED_EARLIER });
    const players = await createPlayers(pool, 60);
    const results = await Promise.allSettled(players.map((id, i) => inventory.reserve(id, offerId, (i % 3) + 1)));
    const granted = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value.quantity] : []));
    expect(granted.reduce((sum, q) => sum + q, 0)).toBeLessThanOrEqual(25);
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(SoldOutError);
    await assertInvariants(pool, offerId);
  });
});
