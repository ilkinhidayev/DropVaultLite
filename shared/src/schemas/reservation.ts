import { z } from 'zod';
import { MAX_QUANTITY, MIN_QUANTITY, PURCHASE_STATUSES, RESERVATION_STATUSES } from '../constants.js';
import { idSchema, isoDateTimeSchema } from './common.js';

/** 1 to 3 whole units. Numbers only: the string "2" is rejected. */
export const quantitySchema = z.number().int().min(MIN_QUANTITY).max(MAX_QUANTITY);

export const createReservationBodySchema = z.object({
  offerId: idSchema,
  quantity: quantitySchema,
});
export type CreateReservationBody = z.infer<typeof createReservationBodySchema>;

export const reservationSchema = z.object({
  id: idSchema,
  offerId: idSchema,
  quantity: quantitySchema,
  status: z.enum(RESERVATION_STATUSES),
  createdAt: isoDateTimeSchema,
  /** Set once when the reservation is created and never changes. */
  expiresAt: isoDateTimeSchema,
});
export type Reservation = z.infer<typeof reservationSchema>;

export const reservationResponseSchema = z.object({
  reservation: reservationSchema,
  /** The status shown to the player: pending, confirmed, failed, expired, or "paid, needs refund". */
  purchaseStatus: z.enum(PURCHASE_STATUSES),
  serverNow: isoDateTimeSchema,
});
export type ReservationResponse = z.infer<typeof reservationResponseSchema>;
