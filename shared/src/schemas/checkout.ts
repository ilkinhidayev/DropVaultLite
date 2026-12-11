import { z } from 'zod';

/** Reply of POST /api/reservations/:id/checkout: where to send the player to pay. */
export const checkoutResponseSchema = z.object({
  payUrl: z.string().url(),
});
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;
