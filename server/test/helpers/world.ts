import { randomUUID } from 'node:crypto';
import type { Pool } from '../../src/db/pool.js';
import { createInventoryService } from '../../src/services/inventory.service.js';
import { createWebhookService } from '../../src/services/webhook.service.js';
import { FakeClock } from './fakeClock.js';

export const START = '2026-12-11T12:00:00Z';
export const OPENED_EARLIER = new Date('2026-12-11T11:00:00Z');

/** A fake clock plus the inventory and webhook services built on it. */
export function createWorld(pool: Pool, holdMinutes = 5) {
  const clock = new FakeClock(START);
  const inventory = createInventoryService({ pool, clock, holdMinutes });
  const webhooks = createWebhookService({ pool, clock, inventory });
  return { clock, inventory, webhooks };
}

export function webhook(reservationId: string, result: 'succeeded' | 'failed', eventId = `evt-${randomUUID()}`) {
  return { eventId, reservationId, result };
}
