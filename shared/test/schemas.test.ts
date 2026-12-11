import { describe, expect, it } from 'vitest';
import {
  CATEGORIES,
  MAX_QUANTITY,
  MIN_QUANTITY,
  PURCHASE_STATUSES,
  apiErrorSchema,
  createReservationBodySchema,
  loginBodySchema,
  offerListQuerySchema,
  offerSchema,
  quantitySchema,
  webhookBodySchema,
} from '../src/index.js';

const UUID = '5b0c1d2e-3f40-4a51-8b62-7c73d84e95f0';

describe('Shared schemas', () => {
  describe('quantity (1 to 3 whole units)', () => {
    it.each([1, 2, 3])('accepts %s', (value) => expect(quantitySchema.safeParse(value).success).toBe(true));
    it.each([0, 4, -1, 1.5, '2', null, undefined, Number.NaN, Infinity])('rejects %j', (value) =>
      expect(quantitySchema.safeParse(value).success).toBe(false),
    );
    it('the limits are 1 and 3', () => {
      expect([MIN_QUANTITY, MAX_QUANTITY]).toEqual([1, 3]);
    });
  });

  it('a reservation body needs an offer id (uuid) and a quantity', () => {
    expect(createReservationBodySchema.safeParse({ offerId: UUID, quantity: 2 }).success).toBe(true);
    expect(createReservationBodySchema.safeParse({ offerId: 'abc', quantity: 2 }).success).toBe(false);
    expect(createReservationBodySchema.safeParse({ quantity: 2 }).success).toBe(false);
    expect(createReservationBodySchema.safeParse({ offerId: UUID }).success).toBe(false);
  });

  describe('webhook body', () => {
    const valid = { eventId: 'evt_1', reservationId: UUID, result: 'succeeded' };
    it('accepts succeeded and failed', () => {
      expect(webhookBodySchema.safeParse(valid).success).toBe(true);
      expect(webhookBodySchema.safeParse({ ...valid, result: 'failed' }).success).toBe(true);
    });
    it.each([{ result: 'refunded' }, { eventId: '' }, { reservationId: 'x' }, { eventId: undefined }])('rejects %j', (change) => {
      expect(webhookBodySchema.safeParse({ ...valid, ...change }).success).toBe(false);
    });
  });

  describe('offer list query', () => {
    it('accepts no filters', () => expect(offerListQuerySchema.safeParse({}).success).toBe(true));
    it('accepts every filter and turns liveOnly into a boolean', () => {
      const parsed = offerListQuerySchema.parse({
        search: 'dragon',
        gameId: UUID,
        category: 'skin',
        openFrom: '2026-12-01',
        openTo: '2026-12-31T10:00:00Z',
        liveOnly: 'true',
      });
      expect(parsed.liveOnly).toBe(true);
      expect(offerListQuerySchema.parse({ liveOnly: 'false' }).liveOnly).toBe(false);
    });
    it.each([{ category: 'weapon' }, { gameId: 'x' }, { openFrom: 'yesterday' }, { liveOnly: 'yes' }])('rejects %j', (query) => {
      expect(offerListQuerySchema.safeParse(query).success).toBe(false);
    });
    it('has the three categories', () => expect(CATEGORIES).toEqual(['currency_pack', 'skin', 'bundle']));
  });

  it('an offer carries a price in whole cents', () => {
    const offer = { id: UUID, gameId: UUID, gameName: 'G', name: 'N', category: 'skin', priceCents: 499, opensAt: '2026-12-11T12:00:00.000Z', stockTotal: 5, available: 3 };
    expect(offerSchema.safeParse(offer).success).toBe(true);
    expect(offerSchema.safeParse({ ...offer, priceCents: 4.99 }).success).toBe(false);
    expect(offerSchema.safeParse({ ...offer, priceCents: 0 }).success).toBe(false);
    expect(offerSchema.safeParse({ ...offer, opensAt: 'tomorrow' }).success).toBe(false);
  });

  it('a login body needs a username and a password', () => {
    expect(loginBodySchema.safeParse({ username: 'a', password: 'b' }).success).toBe(true);
    expect(loginBodySchema.safeParse({ username: 'a' }).success).toBe(false);
    expect(loginBodySchema.safeParse({ username: '', password: 'b' }).success).toBe(false);
  });

  it('an error reply has a known code and a message', () => {
    expect(apiErrorSchema.safeParse({ error: { code: 'sold_out', message: 'x' } }).success).toBe(true);
    expect(apiErrorSchema.safeParse({ error: { code: 'whatever', message: 'x' } }).success).toBe(false);
  });

  it('the purchase statuses include "needs refund"', () => {
    expect(PURCHASE_STATUSES).toEqual(['pending', 'confirmed', 'failed', 'expired', 'refund_needed']);
  });
});
