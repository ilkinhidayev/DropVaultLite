import { afterAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/db/migrate.js';
import { systemClock } from '../src/clock.js';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { createTestPool } from './helpers/db.js';

describe('Smoke', () => {
  const pool = createTestPool(3);
  afterAll(() => pool.end());

  it('the test database is reachable and has all tables', async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    const tables = rows.map((row) => row.table_name);
    for (const name of ['players', 'sessions', 'games', 'offers', 'reservations', 'orders', 'webhook_events']) {
      expect(tables).toContain(name);
    }
  });

  it('running the migrations again changes nothing', async () => {
    expect(await migrate(pool, systemClock)).toEqual([]);
  });

  it('the API answers the health check', async () => {
    const app = buildApp({ pool, clock: systemClock, config: loadConfig({}) });
    const reply = await app.inject({ method: 'GET', url: '/api/health' });
    expect(reply.statusCode).toBe(200);
    expect(reply.json()).toEqual({ status: 'ok' });
    await app.close();
  });

  it('an unknown path gives the shared error shape', async () => {
    const app = buildApp({ pool, clock: systemClock, config: loadConfig({}) });
    const reply = await app.inject({ method: 'GET', url: '/api/nothing-here' });
    expect(reply.statusCode).toBe(404);
    expect(reply.json().error.code).toBe('not_found');
    await app.close();
  });
});
