// Read-only queries about offers and games. Nothing here changes stock (that is only in inventory.repo.ts).

import type { Category } from '@dropvault/shared';
import type { DbClient, Pool } from './pool.js';

type Db = Pool | DbClient;

export interface OfferRow {
  id: string;
  gameId: string;
  gameName: string;
  name: string;
  category: Category;
  priceCents: number;
  opensAt: Date;
  stockTotal: number;
  /** Units a player can reserve right now. Holds past their time already count as free. */
  available: number;
}

export interface GameRow {
  id: string;
  name: string;
}

export interface OfferFilters {
  /** Part of the name, case-insensitive. */
  search?: string;
  gameId?: string;
  category?: Category;
  /** Opens at or after this time. */
  openFrom?: Date;
  /** Opens before this time (exclusive). */
  openBefore?: Date;
  /** Only drops whose opening time has passed. */
  liveOnly?: boolean;
}

/**
 * Lazy expiry on reads. The stored `reserved` counter may still include holds
 * whose time has passed (they are released the next time something touches the
 * offer), so we add those back here. `nowParam` is the SQL parameter holding the
 * time from our Clock, for example `$1`. The query must alias `offers` as `o`.
 * This one expression is reused by every query that shows available units.
 */
export function availableUnitsSql(nowParam: string): string {
  return `(o.stock_total - o.sold - o.reserved + COALESCE((
            SELECT SUM(r.quantity) FROM reservations r
             WHERE r.offer_id = o.id AND r.status = 'active' AND r.expires_at <= ${nowParam}
          ), 0))::int`;
}

interface DbOfferRow {
  id: string;
  game_id: string;
  game_name: string;
  name: string;
  category: Category;
  price_cents: number;
  opens_at: Date;
  stock_total: number;
  available: number;
}

function toOfferRow(row: DbOfferRow): OfferRow {
  return {
    id: row.id,
    gameId: row.game_id,
    gameName: row.game_name,
    name: row.name,
    category: row.category,
    priceCents: row.price_cents,
    opensAt: row.opens_at,
    stockTotal: row.stock_total,
    available: row.available,
  };
}

// $1 is always "now" (from our Clock).
const OFFER_SELECT = `
  SELECT o.id, o.game_id, g.name AS game_name, o.name, o.category, o.price_cents,
         o.opens_at, o.stock_total, ${availableUnitsSql('$1')} AS available
    FROM offers o JOIN games g ON g.id = o.game_id`;

export async function findOfferById(db: Db, offerId: string, now: Date): Promise<OfferRow | null> {
  const result = await db.query<DbOfferRow>(`${OFFER_SELECT} WHERE o.id = $2`, [now, offerId]);
  const row = result.rows[0];
  return row ? toOfferRow(row) : null;
}

/** Escapes backslash, percent and underscore so the search text is matched literally. */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => '\\' + char);
}

/**
 * The offer list: one query, with every filter done in SQL and parameterized.
 * Available units come from the same expression as everywhere else.
 */
export async function listOffers(db: Db, filters: OfferFilters, now: Date): Promise<OfferRow[]> {
  const params: unknown[] = [now];
  const where: string[] = [];
  const param = (value: unknown): string => {
    params.push(value);
    return '$' + params.length;
  };

  if (filters.search) where.push('o.name ILIKE ' + param('%' + escapeLike(filters.search) + '%'));
  if (filters.gameId) where.push('o.game_id = ' + param(filters.gameId));
  if (filters.category) where.push('o.category = ' + param(filters.category));
  if (filters.openFrom) where.push('o.opens_at >= ' + param(filters.openFrom));
  if (filters.openBefore) where.push('o.opens_at < ' + param(filters.openBefore));
  if (filters.liveOnly) where.push('o.opens_at <= $1');

  // ILIKE uses backslash as its default escape character, matching escapeLike above.
  const sql = `${OFFER_SELECT}
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY o.opens_at ASC, o.name ASC`;
  const result = await db.query<DbOfferRow>(sql, params);
  return result.rows.map(toOfferRow);
}

export async function listGames(db: Db): Promise<GameRow[]> {
  const result = await db.query<{ id: string; name: string }>('SELECT id, name FROM games ORDER BY name');
  return result.rows;
}
