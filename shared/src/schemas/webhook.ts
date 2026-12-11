import { z } from 'zod';
import { WEBHOOK_RESULTS } from '../constants.js';
import { idSchema } from './common.js';

/** Sent by the payment provider. `eventId` is unique per payment outcome and is how duplicates are recognized. */
export const webhookBodySchema = z.object({
  eventId: z.string().min(1),
  reservationId: idSchema,
  result: z.enum(WEBHOOK_RESULTS),
});
export type WebhookBody = z.infer<typeof webhookBodySchema>;
