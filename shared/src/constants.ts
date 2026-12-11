// Constants used by both the server and the web app. Defined once, here.

export const CATEGORIES = ['currency_pack', 'skin', 'bundle'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Status of a reservation (a hold on units). `active` is shown to players as "Pending". */
export const RESERVATION_STATUSES = ['active', 'confirmed', 'failed', 'expired'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

/** Status of an order. Orders are created only by a succeeded payment webhook. */
export const ORDER_STATUSES = ['confirmed', 'refund_needed'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Status shown in My purchases: the order's status if there is an order, else the reservation's. */
export const PURCHASE_STATUSES = ['pending', 'confirmed', 'failed', 'expired', 'refund_needed'] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

export const WEBHOOK_RESULTS = ['succeeded', 'failed'] as const;
export type WebhookResult = (typeof WEBHOOK_RESULTS)[number];

export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 3;

/** Default hold time of a reservation, in minutes. Configurable on the server. */
export const DEFAULT_HOLD_MINUTES = 5;

export const ERROR_CODES = [
  'not_open',
  'sold_out',
  'invalid_quantity',
  'invalid_request',
  'unauthorized',
  'not_found',
  'reservation_not_active',
  'payment_unavailable',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
