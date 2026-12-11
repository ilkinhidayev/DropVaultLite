// Read-only queries about offers. Nothing here changes stock (that is only in inventory.repo.ts).

import type { Category } from '@dropvault/shared';
import type { DbClient, Pool } from './pool.js';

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

/**
 * Lazy expiry on reads. The stored `reserved` counter may still include holds
 * whose time has passed (they are released the next time something touches the
 * offer), so we add those back here. `nowParam` is the SQL parameter holding the
 * time from our Clock, for example `$2`. The query must alias `offers` as `o`.
 * This one expression is reused by every query that shows available units.
 */
export function availableUnitsSql(nowParam: string): string {
  return `(o.stock_total - o.sold - o.reserved + COALESCE((
            SELECT SUM(r.quantity) FROM reservations r
             WHERE r.offer_id = o.id AND r.status = 'active' AND r.expires_at <= ${nowParam}
          ), 0))::int`;
}

export async function findOfferById(db: Pool | DbClient, offerId: string, now: Date): Promise<OfferRow | null> {
  const result = await db.query<{
    id: string;
    game_id: string;
    game_name: string;
    name: string;
    category: Category;
    price_cents: number;
    opens_at: Date;
    stock_total: number;
    available: number;
  }>(
    `SELECT o.id, o.game_id, g.name AS game_name, o.name, o.category, o.price_cents,
            o.opens_at, o.stock_total, ${availableUnitsSql('$2')} AS available
       FROM offers o JOIN games g ON g.id = o.game_id
      WHERE o.id = $1`,
    [offerId, now],
  );
  const row = result.rows[0];
  if (!row) return null;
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
