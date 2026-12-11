// The stock rules. Together with db/inventory.repo.ts this is the ONLY place
// that changes stock. Every operation locks the offer row first (see
// docs/architecture.md section 2), so requests for one offer run one at a time.

import { quantitySchema } from '@dropvault/shared';
import type { Clock } from '../clock.js';
import * as repo from '../db/inventory.repo.js';
import type { DbClient, Pool } from '../db/pool.js';
import { withTx } from '../db/tx.js';
import { InvalidQuantityError, NotFoundError, NotOpenError, SoldOutError } from '../errors.js';

export interface InventoryDeps {
  pool: Pool;
  clock: Clock;
  /** How long a reservation holds its units. */
  holdMinutes: number;
}

type ReserveOutcome =
  | { kind: 'ok'; reservation: repo.ReservationRow }
  | { kind: 'not_found' | 'not_open' | 'sold_out' };

export function createInventoryService({ pool, clock, holdMinutes }: InventoryDeps) {
  /**
   * Reserves 1-3 units of an offer for `holdMinutes`. All or nothing.
   * Throws NotOpenError, SoldOutError, InvalidQuantityError or NotFoundError.
   */
  async function reserve(playerId: string, offerId: string, quantity: number): Promise<repo.ReservationRow> {
    if (!quantitySchema.safeParse(quantity).success) throw new InvalidQuantityError();

    const outcome = await withTx<ReserveOutcome>(pool, async (client) => {
      // Step 0: lock the offer.
      const offer = await repo.lockOffer(client, offerId);
      if (!offer) return { kind: 'not_found' };

      // Read the time after the lock, so a request that waited in line uses the current time.
      const now = clock.now();

      // Step 1: release holds whose time has passed. This is committed even if step 2 finds no room.
      await repo.releaseOverdue(client, offerId, now);

      // Step 2: take the units, only if the drop is open and they fit.
      const took = await repo.takeUnits(client, offerId, quantity, 'reserved', now);
      if (!took) return { kind: offer.opensAt > now ? 'not_open' : 'sold_out' };

      // Step 3: record the hold. expires_at is set here once and never changes.
      const expiresAt = new Date(now.getTime() + holdMinutes * 60_000);
      const reservation = await repo.insertReservation(client, {
        offerId,
        playerId,
        quantity,
        createdAt: now,
        expiresAt,
      });
      return { kind: 'ok', reservation };
    });

    switch (outcome.kind) {
      case 'ok':
        return outcome.reservation;
      case 'not_found':
        throw new NotFoundError('Offer not found.');
      case 'not_open':
        throw new NotOpenError();
      case 'sold_out':
        throw new SoldOutError();
    }
  }

  // ---- Operations used by the webhook service. They run inside the caller's transaction. ----

  /**
   * Locks the offer first, then releases overdue holds, then locks and returns the
   * reservation. Because overdue holds are released before we read it, an `active`
   * reservation past its time comes back as `expired`. Returns null if it does not exist.
   */
  async function lockReservationForPayment(
    client: DbClient,
    reservationId: string,
    now: Date,
  ): Promise<repo.ReservationRow | null> {
    const offerId = await repo.findReservationOfferId(client, reservationId);
    if (!offerId) return null;
    await repo.lockOffer(client, offerId);
    await repo.releaseOverdue(client, offerId, now);
    return repo.lockReservation(client, reservationId);
  }

  /** In-time payment: the units move from reserved to sold. */
  function confirmSale(client: DbClient, reservation: repo.ReservationRow, now: Date): Promise<void> {
    return repo.confirmReservation(client, reservation, now);
  }

  /** Failed payment: the reservation fails and its units are released. */
  function releaseAfterFailedPayment(client: DbClient, reservation: repo.ReservationRow, now: Date): Promise<void> {
    return repo.failReservation(client, reservation, now);
  }

  /**
   * Late payment on an expired reservation: the same conditional take as a normal
   * reserve (same rule, same statement), but adding straight to `sold` because the
   * money is already paid. Returns false if someone else already took the units.
   */
  function takeForLatePayment(client: DbClient, reservation: repo.ReservationRow, now: Date): Promise<boolean> {
    return repo.takeUnits(client, reservation.offerId, reservation.quantity, 'sold', now);
  }

  return { reserve, lockReservationForPayment, confirmSale, releaseAfterFailedPayment, takeForLatePayment };
}

export type InventoryService = ReturnType<typeof createInventoryService>;
