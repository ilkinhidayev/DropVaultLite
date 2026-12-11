import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createTestPool } from './helpers/db.js';
import { createGame, createOffer, createPlayer } from './helpers/factories.js';
import { OPENED_EARLIER } from './helpers/world.js';

// The database refuses wrong data on its own, even if the code is wrong (the third safety layer).
describe('Database constraints', () => {
  const pool = createTestPool(3);
  afterAll(() => pool.end());

  const later = new Date('2026-12-11T12:05:00Z');

  async function insertOffer(values: { price?: number; category?: string; stock?: number; reserved?: number; sold?: number }) {
    const gameId = await createGame(pool);
    return pool.query(
      `INSERT INTO offers (game_id, name, category, price_cents, opens_at, stock_total, reserved, sold)
       VALUES ($1, 'x', $2, $3, $4, $5, $6, $7)`,
      [gameId, values.category ?? 'skin', values.price ?? 100, OPENED_EARLIER, values.stock ?? 5, values.reserved ?? 0, values.sold ?? 0],
    );
  }

  it('refuses reserved + sold above the stock', async () => {
    await expect(insertOffer({ stock: 5, reserved: 3, sold: 3 })).rejects.toThrow(/offers_no_oversell/);
  });

  it('refuses negative counters, zero price and negative stock', async () => {
    await expect(insertOffer({ reserved: -1 })).rejects.toThrow();
    await expect(insertOffer({ sold: -1 })).rejects.toThrow();
    await expect(insertOffer({ price: 0 })).rejects.toThrow();
    await expect(insertOffer({ stock: -1 })).rejects.toThrow();
  });

  it('refuses an unknown category', async () => {
    await expect(insertOffer({ category: 'weapon' })).rejects.toThrow();
  });

  it('an update that would oversell is refused', async () => {
    const offerId = await createOffer(pool, { stockTotal: 2, opensAt: OPENED_EARLIER });
    await expect(pool.query('UPDATE offers SET reserved = 3 WHERE id = $1', [offerId])).rejects.toThrow(/offers_no_oversell/);
  });

  it('refuses a reservation quantity outside 1 to 3, or an unknown status', async () => {
    const offerId = await createOffer(pool, { stockTotal: 10, opensAt: OPENED_EARLIER });
    const playerId = await createPlayer(pool);
    const insert = (quantity: number, status = 'active') =>
      pool.query(
        `INSERT INTO reservations (offer_id, player_id, quantity, status, created_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [offerId, playerId, quantity, status, OPENED_EARLIER, later],
      );
    await expect(insert(0)).rejects.toThrow();
    await expect(insert(4)).rejects.toThrow();
    await expect(insert(1, 'paid')).rejects.toThrow();
    await expect(insert(3)).resolves.toBeTruthy();
  });

  it('allows only one order per reservation', async () => {
    const offerId = await createOffer(pool, { stockTotal: 10, opensAt: OPENED_EARLIER });
    const playerId = await createPlayer(pool);
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO reservations (offer_id, player_id, quantity, status, created_at, expires_at)
       VALUES ($1, $2, 1, 'active', $3, $4) RETURNING id`,
      [offerId, playerId, OPENED_EARLIER, later],
    );
    const insertOrder = () =>
      pool.query(`INSERT INTO orders (reservation_id, amount_cents, status, created_at) VALUES ($1, 100, 'confirmed', $2)`, [
        rows[0]!.id,
        later,
      ]);
    await insertOrder();
    await expect(insertOrder()).rejects.toThrow();
  });

  it('allows an event id only once', async () => {
    const eventId = `evt-${randomUUID()}`;
    const offerId = await createOffer(pool, { stockTotal: 10, opensAt: OPENED_EARLIER });
    const playerId = await createPlayer(pool);
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO reservations (offer_id, player_id, quantity, status, created_at, expires_at)
       VALUES ($1, $2, 1, 'active', $3, $4) RETURNING id`,
      [offerId, playerId, OPENED_EARLIER, later],
    );
    const insertEvent = () =>
      pool.query(`INSERT INTO webhook_events (event_id, reservation_id, result, received_at) VALUES ($1, $2, 'succeeded', $3)`, [
        eventId,
        rows[0]!.id,
        later,
      ]);
    await insertEvent();
    await expect(insertEvent()).rejects.toThrow();
  });

  it('no table column has a default that reads the database clock', async () => {
    const { rows } = await pool.query<{ column_default: string }>(
      `SELECT column_default FROM information_schema.columns
        WHERE table_schema = 'public' AND column_default ~* '(now\\(\\)|current_timestamp|current_date|clock_timestamp)'`,
    );
    expect(rows).toEqual([]);
  });
});
