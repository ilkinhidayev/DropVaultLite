import type { WebhookResult } from '@dropvault/shared';
import type { DbClient } from './pool.js';

/**
 * Remembers a webhook by its event id. Returns true if the event is new, false if
 * it was already handled (a duplicate). A repeat from a concurrent request waits
 * for the first one to finish and then also gets false.
 */
export async function recordIfNew(
  client: DbClient,
  event: { eventId: string; reservationId: string; result: WebhookResult; receivedAt: Date },
): Promise<boolean> {
  const result = await client.query(
    `INSERT INTO webhook_events (event_id, reservation_id, result, received_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (event_id) DO NOTHING`,
    [event.eventId, event.reservationId, event.result, event.receivedAt],
  );
  return result.rowCount === 1;
}

/** True if another event (a different event id) for this reservation already carried `result`. */
export async function hasOtherEventWithResult(
  client: DbClient,
  reservationId: string,
  result: WebhookResult,
  excludeEventId: string,
): Promise<boolean> {
  const found = await client.query(
    `SELECT 1 FROM webhook_events WHERE reservation_id = $1 AND result = $2 AND event_id <> $3 LIMIT 1`,
    [reservationId, result, excludeEventId],
  );
  return (found.rowCount ?? 0) > 0;
}
