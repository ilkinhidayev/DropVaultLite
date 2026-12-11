// ALL SQL that changes stock lives in this file. Nothing else may write
// offers.reserved, offers.sold or reservations.status (see CLAUDE.md).
//
// Every function takes a client that is already inside a transaction, and every
// time check takes `now` as a parameter from our Clock. SQL never uses the
// database's own clock.

import type { ReservationStatus } from '@dropvault/shared';
import type { DbClient } from './pool.js';

export interface ReservationRow {
  id: string;
  offerId: string;
  playerId: string;
  quantity: number;
  status: ReservationStatus;
  createdAt: Date;
  expiresAt: Date;
}

/** Step 0: lock the offer row. Everyone else working on this offer waits until we commit. */
export async function lockOffer(client: DbClient, offerId: string): Promise<{ opensAt: Date } | null> {
  const result = await client.query<{ opens_at: Date }>('SELECT opens_at FROM offers WHERE id = $1 FOR UPDATE', [
    offerId,
  ]);
  const row = result.rows[0];
  return row ? { opensAt: row.opens_at } : null;
}

/**
 * Step 1: lazy expiry. Releases the holds of this offer whose time has passed
 * and gives their units back. Returns the number of units released.
 */
export async function releaseOverdue(client: DbClient, offerId: string, now: Date): Promise<number> {
  const released = await client.query<{ quantity: number }>(
    `UPDATE reservations
        SET status = 'expired', resolved_at = $2
      WHERE offer_id = $1 AND status = 'active' AND expires_at <= $2
      RETURNING quantity`,
    [offerId, now],
  );
  const total = released.rows.reduce((sum, row) => sum + row.quantity, 0);
  if (total > 0) {
    await client.query('UPDATE offers SET reserved = reserved - $2 WHERE id = $1', [offerId, total]);
  }
  return total;
}

/** Which counter a successful take adds to. A normal reserve adds to `reserved`; a late payment adds straight to `sold`. */
export type Counter = 'reserved' | 'sold';

// One fixed statement per counter. Identical rule: the drop is open and
// reserved + sold + quantity must not exceed the stock.
const TAKE_SQL: Record<Counter, string> = {
  reserved: `UPDATE offers SET reserved = reserved + $2
              WHERE id = $1 AND opens_at <= $3 AND reserved + sold + $2 <= stock_total`,
  sold: `UPDATE offers SET sold = sold + $2
          WHERE id = $1 AND opens_at <= $3 AND reserved + sold + $2 <= stock_total`,
};

/**
 * Step 2: the conditional take. Adds `quantity` to the counter only if the drop
 * is open and the units fit. Returns false if nothing changed (not open, or no room).
 */
export async function takeUnits(
  client: DbClient,
  offerId: string,
  quantity: number,
  counter: Counter,
  now: Date,
): Promise<boolean> {
  const result = await client.query(TAKE_SQL[counter], [offerId, quantity, now]);
  return result.rowCount === 1;
}

/** Step 3: record the hold. */
export async function insertReservation(
  client: DbClient,
  reservation: { offerId: string; playerId: string; quantity: number; createdAt: Date; expiresAt: Date },
): Promise<ReservationRow> {
  const result = await client.query<{
    id: string;
    offer_id: string;
    player_id: string;
    quantity: number;
    status: ReservationStatus;
    created_at: Date;
    expires_at: Date;
  }>(
    `INSERT INTO reservations (offer_id, player_id, quantity, status, created_at, expires_at)
     VALUES ($1, $2, $3, 'active', $4, $5)
     RETURNING id, offer_id, player_id, quantity, status, created_at, expires_at`,
    [reservation.offerId, reservation.playerId, reservation.quantity, reservation.createdAt, reservation.expiresAt],
  );
  const row = result.rows[0]!;
  return {
    id: row.id,
    offerId: row.offer_id,
    playerId: row.player_id,
    quantity: row.quantity,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

// ---- Operations used by payment webhooks (Phase 4) ----

/** Reads the offer a reservation belongs to, without locking. Used to find the offer to lock first. */
export async function findReservationOfferId(client: DbClient, reservationId: string): Promise<string | null> {
  const result = await client.query<{ offer_id: string }>('SELECT offer_id FROM reservations WHERE id = $1', [
    reservationId,
  ]);
  return result.rows[0]?.offer_id ?? null;
}

/** Locks one reservation row and returns it. Call this only after the offer row is locked. */
export async function lockReservation(client: DbClient, reservationId: string): Promise<ReservationRow | null> {
  const result = await client.query<{
    id: string;
    offer_id: string;
    player_id: string;
    quantity: number;
    status: ReservationStatus;
    created_at: Date;
    expires_at: Date;
  }>(
    `SELECT id, offer_id, player_id, quantity, status, created_at, expires_at
       FROM reservations WHERE id = $1 FOR UPDATE`,
    [reservationId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    offerId: row.offer_id,
    playerId: row.player_id,
    quantity: row.quantity,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

/** A paid, in-time reservation becomes confirmed: its units move from reserved to sold. */
export async function confirmReservation(client: DbClient, reservation: ReservationRow, now: Date): Promise<void> {
  const changed = await client.query(
    `UPDATE reservations SET status = 'confirmed', resolved_at = $2 WHERE id = $1 AND status = 'active'`,
    [reservation.id, now],
  );
  if (changed.rowCount !== 1) throw new Error(`Reservation ${reservation.id} is not active`);
  await client.query('UPDATE offers SET reserved = reserved - $2, sold = sold + $2 WHERE id = $1', [
    reservation.offerId,
    reservation.quantity,
  ]);
}

/** A failed payment: the reservation fails and its units go back to stock right away. */
export async function failReservation(client: DbClient, reservation: ReservationRow, now: Date): Promise<void> {
  const changed = await client.query(
    `UPDATE reservations SET status = 'failed', resolved_at = $2 WHERE id = $1 AND status = 'active'`,
    [reservation.id, now],
  );
  if (changed.rowCount !== 1) throw new Error(`Reservation ${reservation.id} is not active`);
  await client.query('UPDATE offers SET reserved = reserved - $2 WHERE id = $1', [
    reservation.offerId,
    reservation.quantity,
  ]);
}
