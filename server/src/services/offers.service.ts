import type { Game, Offer, OfferListQuery, OfferListResponse, OfferResponse } from '@dropvault/shared';
import type { Clock } from '../clock.js';
import * as repo from '../db/offers.repo.js';
import type { Pool } from '../db/pool.js';
import { NotFoundError } from '../errors.js';

export interface OffersDeps {
  pool: Pool;
  clock: Clock;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function toOfferDto(row: repo.OfferRow): Offer {
  return {
    id: row.id,
    gameId: row.gameId,
    gameName: row.gameName,
    name: row.name,
    category: row.category,
    priceCents: row.priceCents,
    opensAt: row.opensAt.toISOString(),
    stockTotal: row.stockTotal,
    available: row.available,
  };
}

/** A date input (`2026-12-11`) means the whole UTC day; a full time is used as it is. */
function toFilters(query: OfferListQuery): repo.OfferFilters {
  const filters: repo.OfferFilters = {};
  if (query.search) filters.search = query.search;
  if (query.gameId) filters.gameId = query.gameId;
  if (query.category) filters.category = query.category;
  if (query.liveOnly) filters.liveOnly = true;
  if (query.openFrom) {
    filters.openFrom = new Date(DATE_ONLY.test(query.openFrom) ? query.openFrom + 'T00:00:00.000Z' : query.openFrom);
  }
  if (query.openTo) {
    filters.openBefore = DATE_ONLY.test(query.openTo)
      ? new Date(new Date(query.openTo + 'T00:00:00.000Z').getTime() + DAY_MS)
      : new Date(new Date(query.openTo).getTime() + 1);
  }
  return filters;
}

export function createOffersService({ pool, clock }: OffersDeps) {
  async function list(query: OfferListQuery): Promise<OfferListResponse> {
    const now = clock.now();
    const rows = await repo.listOffers(pool, toFilters(query), now);
    return { offers: rows.map(toOfferDto), serverNow: now.toISOString() };
  }

  async function get(offerId: string): Promise<OfferResponse> {
    const now = clock.now();
    const row = await repo.findOfferById(pool, offerId, now);
    if (!row) throw new NotFoundError('Offer not found.');
    return { offer: toOfferDto(row), serverNow: now.toISOString() };
  }

  async function games(): Promise<{ games: Game[] }> {
    return { games: await repo.listGames(pool) };
  }

  return { list, get, games };
}

export type OffersService = ReturnType<typeof createOffersService>;
