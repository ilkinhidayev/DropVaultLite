// Read-only queries for My purchases and for reading one reservation. Nothing here
// changes anything. Every query is filtered by the player id taken from the session.

import type { OrderStatus, ReservationStatus } from '@dropvault/shared';
import type { DbClient, Pool } from './pool.js';

type Db = Pool | DbClient;

export interface PurchaseRow {
  /** The reservation id. */
  id: string;
  offerId: string;
  offerName: string;
  quantity: number;
  /** Price times quantity, in cents. */
  amountCents: number;
  createdAt: Date;
  expiresAt: Date;
  reservationStatus: ReservationStatus;
  /** Present once a succeeded webhook created an order. */
  orderStatus: OrderStatus | null;
}

interface DbPurchaseRow {
  id: string;
  offer_id: string;
  offer_name: string;
  quantity: number;
  amount_cents: number;
  created_at: Date;
  expires_at: Date;
  reservation_status: ReservationStatus;
  order_status: OrderStatus | null;
}

// One join: reservation + its offer + its order if there is one. No extra lookups per row.
const PURCHASE_SELECT = `
  SELECT r.id, r.offer_id, o.name AS offer_name, r.quantity, o.price_cents * r.quantity AS amount_cents,
         r.created_at, r.expires_at,
         r.status AS reservation_status, ord.status AS order_status
    FROM reservations r
    JOIN offers o ON o.id = r.offer_id
    LEFT JOIN orders ord ON ord.reservation_id = r.id`;

function toRow(row: DbPurchaseRow): PurchaseRow {
  return {
    id: row.id,
    offerId: row.offer_id,
    offerName: row.offer_name,
    quantity: row.quantity,
    amountCents: row.amount_cents,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    reservationStatus: row.reservation_status,
    orderStatus: row.order_status,
  };
}

/** The player's own purchases, newest first. */
export async function listPurchasesForPlayer(db: Db, playerId: string): Promise<PurchaseRow[]> {
  const result = await db.query<DbPurchaseRow>(`${PURCHASE_SELECT} WHERE r.player_id = $1 ORDER BY r.created_at DESC`, [
    playerId,
  ]);
  return result.rows.map(toRow);
}

/** One reservation, only if it belongs to the player. Someone else's reservation looks like it does not exist. */
export async function findPurchaseForPlayer(
  db: Db,
  reservationId: string,
  playerId: string,
): Promise<PurchaseRow | null> {
  const result = await db.query<DbPurchaseRow>(`${PURCHASE_SELECT} WHERE r.id = $1 AND r.player_id = $2`, [
    reservationId,
    playerId,
  ]);
  const row = result.rows[0];
  return row ? toRow(row) : null;
}
