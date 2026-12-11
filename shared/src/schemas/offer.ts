import { z } from 'zod';
import { CATEGORIES } from '../constants.js';
import { centsSchema, idSchema, isoDateTimeSchema } from './common.js';

export const categorySchema = z.enum(CATEGORIES);

export const gameSchema = z.object({
  id: idSchema,
  name: z.string(),
});
export type Game = z.infer<typeof gameSchema>;

export const offerSchema = z.object({
  id: idSchema,
  gameId: idSchema,
  gameName: z.string(),
  name: z.string(),
  category: categorySchema,
  priceCents: centsSchema,
  opensAt: isoDateTimeSchema,
  stockTotal: z.number().int().nonnegative(),
  /** Units a player can still reserve right now (expired holds already counted back). */
  available: z.number().int().nonnegative(),
});
export type Offer = z.infer<typeof offerSchema>;

/** `serverNow` lets the web app correct a wrong clock on the player's device. */
export const offerListResponseSchema = z.object({
  offers: z.array(offerSchema),
  serverNow: isoDateTimeSchema,
});
export type OfferListResponse = z.infer<typeof offerListResponseSchema>;

export const offerResponseSchema = z.object({
  offer: offerSchema,
  serverNow: isoDateTimeSchema,
});
export type OfferResponse = z.infer<typeof offerResponseSchema>;

export const gameListResponseSchema = z.object({ games: z.array(gameSchema) });
export type GameListResponse = z.infer<typeof gameListResponseSchema>;

/** A date from a date input (`2026-12-11`) or a full UTC time. */
const dateOrDateTimeSchema = z.union([z.iso.date(), isoDateTimeSchema]);

/** Query string of GET /api/offers. Every filter is optional and filters combine. */
export const offerListQuerySchema = z.object({
  search: z.string().trim().min(1).optional(),
  gameId: idSchema.optional(),
  category: categorySchema.optional(),
  openFrom: dateOrDateTimeSchema.optional(),
  openTo: dateOrDateTimeSchema.optional(),
  liveOnly: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});
export type OfferListQuery = z.infer<typeof offerListQuerySchema>;
