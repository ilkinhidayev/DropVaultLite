// Demo data: 2 games, 2 players, 40 offers. Opening times are relative to the time
// of seeding, so some drops are already open, some are upcoming, and two open a few
// minutes after seeding (so a drop opens during the demo). Run `npm run reseed` to
// reset everything and start the clock again.

import type { Category } from '@dropvault/shared';
import type { Clock } from '../clock.js';
import { hashPassword } from '../password.js';
import type { Pool } from './pool.js';
import { withTx } from './tx.js';

/** Logins for the two seeded players. Written in the README too. */
export const SEED_PLAYERS = [
  { username: 'alice', password: 'password123', displayName: 'Alice' },
  { username: 'bob', password: 'password123', displayName: 'Bob' },
] as const;

interface OfferSpec {
  name: string;
  category: Category;
  priceCents: number;
}

const GAMES: { name: string; offers: OfferSpec[] }[] = [
  {
    name: 'Starforge Online',
    offers: [
      ...['Stardust Pouch', 'Stardust Crate', 'Stardust Chest', 'Stardust Vault', 'Nova Coin Stack', 'Nova Coin Hoard', 'Starlight Fund'].map(
        (name, i) => ({ name, category: 'currency_pack' as const, priceCents: [199, 499, 999, 1999, 2999, 4999, 7999][i]! }),
      ),
      ...['Nebula Armor', 'Comet Blade', 'Eclipse Cloak', 'Aurora Wings', 'Pulsar Helm', 'Quasar Visor', 'Orbit Boots'].map(
        (name, i) => ({ name, category: 'skin' as const, priceCents: [699, 899, 1299, 1499, 1999, 2499, 999][i]! }),
      ),
      ...['Starter Fleet Bundle', "Captain's Bundle", 'Void Hunter Bundle', 'Galaxy Pass Bundle', 'Supernova Bundle', 'Cosmic Collector Bundle'].map(
        (name, i) => ({ name, category: 'bundle' as const, priceCents: [1499, 2499, 3499, 4499, 5999, 8999][i]! }),
      ),
    ],
  },
  {
    name: 'Mythic Raiders',
    offers: [
      ...['Gold Purse', 'Gold Satchel', 'Gold Coffer', 'Gold Hoard', 'Rune Shard Pack', 'Rune Shard Crate', 'Dragon Coin Fund'].map(
        (name, i) => ({ name, category: 'currency_pack' as const, priceCents: [149, 449, 899, 1899, 2799, 4799, 6999][i]! }),
      ),
      ...['Dragonscale Armor', 'Phoenix Mantle', 'Shadow Fang Blade', 'Frostbite Helm', 'Ember Gauntlets', 'Moonlit Bow', 'Storm Crown'].map(
        (name, i) => ({ name, category: 'skin' as const, priceCents: [799, 1099, 1399, 1599, 899, 1799, 2299][i]! }),
      ),
      ...['Raider Starter Bundle', 'Guild Champion Bundle', 'Dragon Slayer Bundle', "Legend's Bundle", 'Mythic Vault Bundle', 'Warlord Bundle'].map(
        (name, i) => ({ name, category: 'bundle' as const, priceCents: [1299, 2299, 3299, 4299, 5499, 7999][i]! }),
      ),
    ],
  },
];

// Minutes from seeding to opening. Negative = already open. Cycled over the offers.
const OPEN_OFFSETS_MINUTES = [-4320, -1440, -600, -180, -45, 90, 360, 1440, 4320, -2880, 720, -90, 2880];
const STOCKS = [10, 25, 50, 5, 100, 20, 15, 40, 8, 30];

/** Overrides so the demo has predictable drops. Keyed by offer name. */
const DEMO_OVERRIDES: Record<string, { opensInMinutes: number; stock: number }> = {
  'Nebula Armor': { opensInMinutes: 2, stock: 15 }, // opens two minutes after seeding
  'Phoenix Mantle': { opensInMinutes: 5, stock: 10 }, // opens five minutes after seeding
  'Stardust Vault': { opensInMinutes: -120, stock: 3 }, // already open, very little stock
};

export async function seedDatabase(pool: Pool, clock: Clock): Promise<void> {
  const now = clock.now();
  await withTx(pool, async (client) => {
    for (const player of SEED_PLAYERS) {
      await client.query('INSERT INTO players (username, password_hash, display_name) VALUES ($1, $2, $3)', [
        player.username,
        hashPassword(player.password),
        player.displayName,
      ]);
    }

    let index = 0;
    for (const game of GAMES) {
      const gameRow = await client.query<{ id: string }>('INSERT INTO games (name) VALUES ($1) RETURNING id', [
        game.name,
      ]);
      const gameId = gameRow.rows[0]!.id;
      for (const offer of game.offers) {
        const demo = DEMO_OVERRIDES[offer.name];
        const offsetMinutes = demo?.opensInMinutes ?? OPEN_OFFSETS_MINUTES[index % OPEN_OFFSETS_MINUTES.length]!;
        const stock = demo?.stock ?? STOCKS[index % STOCKS.length]!;
        const opensAt = new Date(now.getTime() + offsetMinutes * 60_000);
        await client.query(
          `INSERT INTO offers (game_id, name, category, price_cents, opens_at, stock_total)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [gameId, offer.name, offer.category, offer.priceCents, opensAt, stock],
        );
        index += 1;
      }
    }
  });
}

/** Seeds only when the database has no offers yet. Returns true if it seeded. */
export async function seedIfEmpty(pool: Pool, clock: Clock): Promise<boolean> {
  const { rows } = await pool.query<{ total: number }>('SELECT count(*)::int AS total FROM offers');
  if (rows[0]!.total > 0) return false;
  await seedDatabase(pool, clock);
  return true;
}

/** Deletes all data and seeds again, so the "opens in a few minutes" drops are fresh. */
export async function resetAndSeed(pool: Pool, clock: Clock): Promise<void> {
  await pool.query(
    'TRUNCATE webhook_events, orders, reservations, offers, games, sessions, players RESTART IDENTITY CASCADE',
  );
  await seedDatabase(pool, clock);
}
