import { z } from 'zod';
import { PURCHASE_STATUSES } from '../constants.js';
import { idSchema, isoDateTimeSchema } from './common.js';
import { quantitySchema } from './reservation.js';

/** One row of My purchases. */
export const purchaseSchema = z.object({
  id: idSchema,
  offerName: z.string(),
  quantity: quantitySchema,
  /** When the reservation was made. */
  createdAt: isoDateTimeSchema,
  status: z.enum(PURCHASE_STATUSES),
});
export type Purchase = z.infer<typeof purchaseSchema>;

export const purchaseListResponseSchema = z.object({
  purchases: z.array(purchaseSchema),
  serverNow: isoDateTimeSchema,
});
export type PurchaseListResponse = z.infer<typeof purchaseListResponseSchema>;
