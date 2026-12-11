import assert from 'node:assert/strict';
import type { Pool } from '../../src/db/pool.js';

/**
 * Checks the stock rules for one offer. Throws if any is broken:
 * - stock never below zero, and reserved + sold never above stock;
 * - the `reserved` counter equals the quantity of reservations still `active`;
 * - the `sold` counter equals the quantity of `confirmed` orders.
 */
export async function assertInvariants(pool: Pool, offerId: string): Promise<void> {
  const offer = await pool.query<{ stock_total: number; reserved: number; sold: number }>(
    'SELECT stock_total, reserved, sold FROM offers WHERE id = $1',
    [offerId],
  );
  const row = offer.rows[0];
  assert.ok(row, `offer ${offerId} exists`);

  assert.ok(row.stock_total >= 0, 'stock is not below zero');
  assert.ok(row.reserved >= 0, 'reserved is not below zero');
  assert.ok(row.sold >= 0, 'sold is not below zero');
  assert.ok(
    row.reserved + row.sold <= row.stock_total,
    `reserved (${row.reserved}) + sold (${row.sold}) must not exceed stock (${row.stock_total})`,
  );

  const active = await pool.query<{ total: number }>(
    `SELECT COALESCE(SUM(quantity), 0)::int AS total FROM reservations WHERE offer_id = $1 AND status = 'active'`,
    [offerId],
  );
  assert.equal(row.reserved, active.rows[0]!.total, 'reserved counter equals the active reservations');

  const sold = await pool.query<{ total: number }>(
    `SELECT COALESCE(SUM(r.quantity), 0)::int AS total
       FROM orders o JOIN reservations r ON r.id = o.reservation_id
      WHERE r.offer_id = $1 AND o.status = 'confirmed'`,
    [offerId],
  );
  assert.equal(row.sold, sold.rows[0]!.total, 'sold counter equals the confirmed orders');
}
