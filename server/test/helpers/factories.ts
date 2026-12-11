import { randomUUID } from 'node:crypto';
import type { Category } from '@dropvault/shared';
import type { Pool } from '../../src/db/pool.js';

// Every name is unique, so tests never collide with each other or with seed data.

export async function createPlayer(pool: Pool): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO players (username, password_hash, display_name) VALUES ($1, 'x', 'Test player') RETURNING id`,
    [`test-${randomUUID()}`],
  );
  return rows[0]!.id;
}

/** Creates many players in one statement. Returns their ids. */
export async function createPlayers(pool: Pool, count: number): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO players (username, password_hash, display_name)
     SELECT 'test-' || gen_random_uuid(), 'x', 'Test player' FROM generate_series(1, $1::int)
     RETURNING id`,
    [count],
  );
  return rows.map((row) => row.id);
}

/** Starts a session for each player, so tests can call the API as them. Returns one token per player. */
export async function createSessions(pool: Pool, playerIds: string[]): Promise<string[]> {
  const tokens = playerIds.map(() => randomUUID());
  await pool.query(
    `INSERT INTO sessions (token, player_id, created_at)
     SELECT t.token, t.player_id, $3 FROM unnest($1::text[], $2::uuid[]) AS t(token, player_id)`,
    [tokens, playerIds, new Date('2026-12-11T12:00:00Z')],
  );
  return tokens;
}

export async function createGame(pool: Pool): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(`INSERT INTO games (name) VALUES ($1) RETURNING id`, [
    `Test game ${randomUUID()}`,
  ]);
  return rows[0]!.id;
}

export interface OfferOptions {
  opensAt: Date;
  stockTotal: number;
  gameId?: string;
  name?: string;
  category?: Category;
  priceCents?: number;
}

export async function createOffer(pool: Pool, options: OfferOptions): Promise<string> {
  const gameId = options.gameId ?? (await createGame(pool));
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO offers (game_id, name, category, price_cents, opens_at, stock_total)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [
      gameId,
      options.name ?? `Test offer ${randomUUID()}`,
      options.category ?? 'skin',
      options.priceCents ?? 499,
      options.opensAt,
      options.stockTotal,
    ],
  );
  return rows[0]!.id;
}
