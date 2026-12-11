import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { SoldOutError } from '../../src/errors.js';
import { createInventoryService } from '../../src/services/inventory.service.js';
import { createTestPool } from '../helpers/db.js';
import { FakeClock } from '../helpers/fakeClock.js';
import { createOffer, createPlayers, createSessions } from '../helpers/factories.js';
import { assertInvariants } from '../helpers/invariants.js';

describe('No oversell (FR-15)', () => {
  const pool = createTestPool(20);
  afterAll(() => pool.end());

  it('200 parallel reserve attempts from different players on a 20-unit offer give exactly 20 reservations', async () => {
    const clock = new FakeClock('2026-12-11T12:00:00Z');
    const inventory = createInventoryService({ pool, clock, holdMinutes: 5 });

    // The drop opened an hour ago. The test creates its own offer and its own players.
    const offerId = await createOffer(pool, {
      stockTotal: 20,
      opensAt: new Date('2026-12-11T11:00:00Z'),
    });
    const playerIds = await createPlayers(pool, 200);

    const results = await Promise.allSettled(playerIds.map((playerId) => inventory.reserve(playerId, offerId, 1)));

    const succeeded = results.filter((result) => result.status === 'fulfilled');
    const failed = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');

    expect(succeeded).toHaveLength(20);
    expect(failed).toHaveLength(180);
    for (const result of failed) expect(result.reason).toBeInstanceOf(SoldOutError);

    // Stock never below zero, reserved + sold never above stock, counters match the rows.
    await assertInvariants(pool, offerId);

    const offer = await pool.query('SELECT stock_total, reserved, sold FROM offers WHERE id = $1', [offerId]);
    expect(offer.rows[0]).toEqual({ stock_total: 20, reserved: 20, sold: 0 });

    const reservations = await pool.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM reservations WHERE offer_id = $1',
      [offerId],
    );
    expect(reservations.rows[0]!.total).toBe(20);
  });

  // The same test through the real HTTP route: 200 logged-in players call POST /api/reservations at once.
  it('200 parallel POST /api/reservations from different logged-in players give exactly 20 reservations', async () => {
    const clock = new FakeClock('2026-12-11T12:00:00Z');
    const app = buildApp({ pool, clock, config: loadConfig({}) });
    try {
      const offerId = await createOffer(pool, {
        stockTotal: 20,
        opensAt: new Date('2026-12-11T11:00:00Z'),
      });
      const playerIds = await createPlayers(pool, 200);
      const tokens = await createSessions(pool, playerIds);

      const replies = await Promise.all(
        tokens.map((token) =>
          app.inject({
            method: 'POST',
            url: '/api/reservations',
            headers: { authorization: `Bearer ${token}` },
            payload: { offerId, quantity: 1 },
          }),
        ),
      );

      expect(replies.filter((reply) => reply.statusCode === 201)).toHaveLength(20);
      const refused = replies.filter((reply) => reply.statusCode === 409);
      expect(refused).toHaveLength(180);
      for (const reply of refused) expect(reply.json().error.code).toBe('sold_out');

      await assertInvariants(pool, offerId);
    } finally {
      await app.close();
    }
  });
});
