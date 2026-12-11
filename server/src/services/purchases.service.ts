import type {
  Purchase,
  PurchaseListResponse,
  PurchaseStatus,
  Reservation,
  ReservationResponse,
  ReservationStatus,
} from '@dropvault/shared';
import type { Clock } from '../clock.js';
import type { Pool } from '../db/pool.js';
import * as repo from '../db/purchases.repo.js';
import { NotFoundError } from '../errors.js';

export interface PurchasesDeps {
  pool: Pool;
  clock: Clock;
}

/**
 * The status shown to the player. If there is an order, its status wins. Otherwise
 * it comes from the reservation and the clock: an `active` hold past its time is
 * shown as expired even if nothing has released it yet.
 */
export function purchaseStatusOf(
  row: Pick<repo.PurchaseRow, 'reservationStatus' | 'orderStatus' | 'expiresAt'>,
  now: Date,
): PurchaseStatus {
  if (row.orderStatus) return row.orderStatus;
  switch (row.reservationStatus) {
    case 'active':
      return row.expiresAt <= now ? 'expired' : 'pending';
    case 'confirmed':
      return 'confirmed';
    case 'failed':
      return 'failed';
    case 'expired':
      return 'expired';
  }
}

function reservationStatusOf(row: Pick<repo.PurchaseRow, 'reservationStatus' | 'expiresAt'>, now: Date): ReservationStatus {
  return row.reservationStatus === 'active' && row.expiresAt <= now ? 'expired' : row.reservationStatus;
}

/** A reservation as the API shows it. Used for a new reservation and for reading one. */
export function toReservationResponse(
  row: Pick<repo.PurchaseRow, 'id' | 'offerId' | 'quantity' | 'createdAt' | 'expiresAt' | 'reservationStatus' | 'orderStatus'>,
  now: Date,
): ReservationResponse {
  const reservation: Reservation = {
    id: row.id,
    offerId: row.offerId,
    quantity: row.quantity,
    status: reservationStatusOf(row, now),
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
  return { reservation, purchaseStatus: purchaseStatusOf(row, now), serverNow: now.toISOString() };
}

export function createPurchasesService({ pool, clock }: PurchasesDeps) {
  async function list(playerId: string): Promise<PurchaseListResponse> {
    const now = clock.now();
    const rows = await repo.listPurchasesForPlayer(pool, playerId);
    const purchases: Purchase[] = rows.map((row) => ({
      id: row.id,
      offerName: row.offerName,
      quantity: row.quantity,
      createdAt: row.createdAt.toISOString(),
      status: purchaseStatusOf(row, now),
    }));
    return { purchases, serverNow: now.toISOString() };
  }

  /** One of the player's own reservations. Anyone else's gives "not found". */
  async function getReservation(playerId: string, reservationId: string): Promise<ReservationResponse> {
    const now = clock.now();
    const row = await repo.findPurchaseForPlayer(pool, reservationId, playerId);
    if (!row) throw new NotFoundError('Reservation not found.');
    return toReservationResponse(row, now);
  }

  return { list, getReservation };
}

export type PurchasesService = ReturnType<typeof createPurchasesService>;
