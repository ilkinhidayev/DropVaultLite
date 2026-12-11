import { checkoutResponseSchema, type CheckoutResponse } from '@dropvault/shared';
import { z } from 'zod';
import type { Clock } from '../clock.js';
import type { Config } from '../config.js';
import type { Pool } from '../db/pool.js';
import * as repo from '../db/purchases.repo.js';
import { NotFoundError, PaymentUnavailableError, ReservationNotActiveError } from '../errors.js';

export interface CheckoutDeps {
  pool: Pool;
  clock: Clock;
  config: Pick<Config, 'paymentsUrl' | 'webhookUrl' | 'webUrl'>;
}

const sessionReplySchema = z.object({ sessionId: z.string(), payUrl: z.string() });

export function createCheckoutService({ pool, clock, config }: CheckoutDeps) {
  /**
   * Starts a payment for the player's own reservation and returns the pay page address.
   * It does not change stock or the reservation: only the webhook confirms a purchase.
   */
  async function start(playerId: string, reservationId: string): Promise<CheckoutResponse> {
    const now = clock.now();
    const row = await repo.findPurchaseForPlayer(pool, reservationId, playerId);
    if (!row) throw new NotFoundError('Reservation not found.');
    if (row.reservationStatus !== 'active' || row.expiresAt <= now) throw new ReservationNotActiveError();

    let reply: Response;
    try {
      reply = await fetch(`${config.paymentsUrl}/sessions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          reservationId: row.id,
          amountCents: row.amountCents,
          webhookUrl: config.webhookUrl,
          returnUrl: `${config.webUrl}/reservations/${row.id}`,
        }),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new PaymentUnavailableError();
    }
    if (!reply.ok) throw new PaymentUnavailableError();
    const session = sessionReplySchema.safeParse(await reply.json());
    if (!session.success) throw new PaymentUnavailableError();
    return checkoutResponseSchema.parse({ payUrl: session.data.payUrl });
  }

  return { start };
}

export type CheckoutService = ReturnType<typeof createCheckoutService>;
