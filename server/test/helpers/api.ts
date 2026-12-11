import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { loadConfig, type Config } from '../../src/config.js';
import type { Pool } from '../../src/db/pool.js';
import { hashPassword } from '../../src/password.js';
import { FakeClock } from './fakeClock.js';
import { START } from './world.js';

export function createTestApp(pool: Pool, overrides: Record<string, string> = {}) {
  const clock = new FakeClock(START);
  const config: Config = loadConfig({ HOLD_MINUTES: '5', ...overrides });
  const app = buildApp({ pool, clock, config });
  return { app, clock, config };
}

export interface TestPlayer {
  id: string;
  username: string;
  password: string;
  token: string;
}

/** A player with a real password hash and a session, so tests can log in or call the API with the token. */
export async function createLoginPlayer(pool: Pool, app?: FastifyInstance): Promise<TestPlayer> {
  const username = `user-${randomUUID()}`;
  const password = 'pass-' + randomUUID();
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO players (username, password_hash, display_name) VALUES ($1, $2, $3) RETURNING id`,
    [username, hashPassword(password), `Player ${username.slice(5, 9)}`],
  );
  let token = '';
  if (app) {
    const reply = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } });
    token = reply.json().token;
  }
  return { id: rows[0]!.id, username, password, token };
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
