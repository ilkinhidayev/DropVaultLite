import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetAndSeed, seedIfEmpty, SEED_PLAYERS } from '../src/db/seed.js';
import { createTestApp } from './helpers/api.js';
import { createTestPool } from './helpers/db.js';
import { FakeClock } from './helpers/fakeClock.js';
import { START } from './helpers/world.js';

describe('Seed data (FR-2)', () => {
  const pool = createTestPool(5);
  const clock = new FakeClock(START);
  beforeAll(() => resetAndSeed(pool, clock));
  afterAll(async () => {
    // Leave the test database empty for the other test files.
    await pool.query('TRUNCATE webhook_events, orders, reservations, offers, games, sessions, players RESTART IDENTITY CASCADE');
    await pool.end();
  });

  const count = async (table: string) => (await pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM ${table}`)).rows[0]!.total;

  it('creates 2 games, 2 players and about 40 offers in 3 categories', async () => {
    expect(await count('games')).toBe(2);
    expect(await count('players')).toBe(2);
    expect(await count('offers')).toBe(40);
    expect((await pool.query('SELECT DISTINCT category FROM offers')).rows).toHaveLength(3);
  });

  it('has drops that are open, drops that are upcoming, and some with little stock', async () => {
    const { rows } = await pool.query<{ open: number; upcoming: number; small: number }>(
      `SELECT count(*) FILTER (WHERE opens_at <= $1)::int AS open,
              count(*) FILTER (WHERE opens_at > $1)::int AS upcoming,
              count(*) FILTER (WHERE stock_total <= 5)::int AS small FROM offers`,
      [clock.now()],
    );
    expect(rows[0]!.open).toBeGreaterThan(10);
    expect(rows[0]!.upcoming).toBeGreaterThan(10);
    expect(rows[0]!.small).toBeGreaterThan(0);
  });

  it('two drops open a few minutes after seeding, so one opens during a demo', async () => {
    const { rows } = await pool.query<{ minutes: number }>(
      `SELECT (extract(epoch FROM opens_at - $1) / 60)::int AS minutes FROM offers WHERE opens_at > $1 ORDER BY opens_at LIMIT 2`,
      [clock.now()],
    );
    expect(rows.map((row) => row.minutes)).toEqual([2, 5]);
  });

  it('every offer has a positive price in cents and stock above zero', async () => {
    const { rows } = await pool.query('SELECT 1 FROM offers WHERE price_cents <= 0 OR stock_total <= 0 OR reserved <> 0 OR sold <> 0');
    expect(rows).toEqual([]);
  });

  it('both seeded players can log in with the documented passwords', async () => {
    const { app } = createTestApp(pool);
    for (const player of SEED_PLAYERS) {
      const reply = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: player.username, password: player.password } });
      expect(reply.statusCode, player.username).toBe(200);
    }
    await app.close();
  });

  it('seeding again on a filled database does nothing; reset starts over with the same numbers', async () => {
    expect(await seedIfEmpty(pool, clock)).toBe(false);
    expect(await count('offers')).toBe(40);
    await resetAndSeed(pool, clock);
    expect(await count('offers')).toBe(40);
    expect(await count('players')).toBe(2);
  });
});
