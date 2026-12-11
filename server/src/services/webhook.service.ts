// Handles payment webhooks. The rules are in docs/architecture.md section 5 and
// DECISIONS.md decision 3. This service decides WHAT to do; every change to stock
// is done by the inventory service (the only place that touches stock).

import type { WebhookBody } from '@dropvault/shared';
import type { Clock } from '../clock.js';
import * as orders from '../db/orders.repo.js';
import type { Pool } from '../db/pool.js';
import { withTx } from '../db/tx.js';
import * as events from '../db/webhookEvents.repo.js';
import type { InventoryService } from './inventory.service.js';

export type WebhookOutcome =
  | 'confirmed' // paid in time: units sold, order confirmed
  | 'failed' // payment failed: units released
  | 'late_confirmed' // paid after expiry, units were still free: order confirmed
  | 'refund_needed' // paid after expiry, someone else took the units: order "Paid, needs refund"
  | 'duplicate' // this event id was already handled
  | 'ignored'; // the first final result already won, or nothing to do

export interface WebhookDeps {
  pool: Pool;
  clock: Clock;
  inventory: InventoryService;
}

export function createWebhookService({ pool, clock, inventory }: WebhookDeps) {
  async function handle(body: WebhookBody): Promise<WebhookOutcome> {
    // The time the backend receives the webhook decides whether it is "in time".
    const receivedAt = clock.now();

    // One transaction: if anything fails, the event is not recorded and the provider can retry.
    return withTx<WebhookOutcome>(pool, async (client) => {
      // 1. Duplicate? Record the event id. A repeat changes nothing.
      const isNew = await events.recordIfNew(client, {
        eventId: body.eventId,
        reservationId: body.reservationId,
        result: body.result,
        receivedAt,
      });
      if (!isNew) return 'duplicate';

      // 2. Lock the offer, release overdue holds (so an active reservation past its time reads as expired), lock the reservation.
      const reservation = await inventory.lockReservationForPayment(client, body.reservationId, receivedAt);
      if (!reservation) return 'ignored';

      // 3. The first final result wins. Any final reservation status means a result already won.
      if (body.result === 'failed') {
        if (reservation.status !== 'active') return 'ignored';
        await inventory.releaseAfterFailedPayment(client, reservation, receivedAt);
        return 'failed';
      }

      switch (reservation.status) {
        case 'active': {
          await inventory.confirmSale(client, reservation, receivedAt);
          await createOrder(client, reservation.id, 'confirmed', receivedAt);
          return 'confirmed';
        }
        case 'confirmed':
        case 'failed':
          return 'ignored';
        case 'expired': {
          // Late payment. The reservation stays expired; the order records what happened.
          if (await orders.orderExistsForReservation(client, reservation.id)) return 'ignored';
          // A failed result already arrived for this reservation, so it won.
          if (await events.hasOtherEventWithResult(client, reservation.id, 'failed', body.eventId)) return 'ignored';

          const took = await inventory.takeForLatePayment(client, reservation, receivedAt);
          await createOrder(client, reservation.id, took ? 'confirmed' : 'refund_needed', receivedAt);
          return took ? 'late_confirmed' : 'refund_needed';
        }
      }
    });
  }

  async function createOrder(
    client: Parameters<typeof orders.insertOrder>[0],
    reservationId: string,
    status: Parameters<typeof orders.insertOrder>[2],
    createdAt: Date,
  ): Promise<void> {
    const created = await orders.insertOrder(client, reservationId, status, createdAt);
    if (!created) throw new Error(`Order for reservation ${reservationId} already exists`);
  }

  return { handle };
}

export type WebhookService = ReturnType<typeof createWebhookService>;
