import type { OrderStatus } from '@dropvault/shared';
import type { DbClient } from './pool.js';

/** True if this reservation already has an order. */
export async function orderExistsForReservation(client: DbClient, reservationId: string): Promise<boolean> {
  const found = await client.query('SELECT 1 FROM orders WHERE reservation_id = $1', [reservationId]);
  return (found.rowCount ?? 0) > 0;
}

/**
 * Creates the order for a reservation. The amount is the offer's price times the
 * quantity, in cents. There is at most one order per reservation (unique key), so
 * a repeat can never create a second one. Returns true if the order was created.
 */
export async function insertOrder(
  client: DbClient,
  reservationId: string,
  status: OrderStatus,
  createdAt: Date,
): Promise<boolean> {
  const result = await client.query(
    `INSERT INTO orders (reservation_id, amount_cents, status, created_at)
     SELECT r.id, o.price_cents * r.quantity, $2, $3
       FROM reservations r JOIN offers o ON o.id = r.offer_id
      WHERE r.id = $1
     ON CONFLICT (reservation_id) DO NOTHING`,
    [reservationId, status, createdAt],
  );
  return result.rowCount === 1;
}
