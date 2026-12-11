import { afterAll, describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/password.js';
import { createTestApp, createLoginPlayer, bearer } from './helpers/api.js';
import { createTestPool } from './helpers/db.js';

describe('Login and sessions (FR-1)', () => {
  const pool = createTestPool(5);
  const { app } = createTestApp(pool);
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  const login = (payload: unknown) => app.inject({ method: 'POST', url: '/api/auth/login', payload: payload as object });

  it('logs in with the right password and gives a token and the player', async () => {
    const player = await createLoginPlayer(pool);
    const reply = await login({ username: player.username, password: player.password });
    expect(reply.statusCode).toBe(200);
    const body = reply.json();
    expect(body.token).toMatch(/^[0-9a-f]{64}$/);
    expect(body.player).toMatchObject({ id: player.id, username: player.username });
    expect(body.player.passwordHash).toBeUndefined();
  });

  it('a wrong password and an unknown user get the same 401', async () => {
    const player = await createLoginPlayer(pool);
    const wrong = await login({ username: player.username, password: 'nope' });
    const unknown = await login({ username: 'nobody-here', password: 'nope' });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());
    expect(wrong.json().error.code).toBe('unauthorized');
  });

  it('a body without a username or password is a 400', async () => {
    expect((await login({})).statusCode).toBe(400);
    expect((await login({ username: 'x' })).statusCode).toBe(400);
  });

  it('every login gets its own token, and both work', async () => {
    const player = await createLoginPlayer(pool);
    const a = (await login({ username: player.username, password: player.password })).json().token;
    const b = (await login({ username: player.username, password: player.password })).json().token;
    expect(a).not.toBe(b);
    for (const token of [a, b]) {
      expect((await app.inject({ method: 'GET', url: '/api/me', headers: bearer(token) })).statusCode).toBe(200);
    }
  });

  it('/api/me returns the player of the token', async () => {
    const player = await createLoginPlayer(pool, app);
    const reply = await app.inject({ method: 'GET', url: '/api/me', headers: bearer(player.token) });
    expect(reply.json().player.id).toBe(player.id);
  });

  it('/api/me without a token, with a made-up token or a wrong scheme is 401', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/me' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: bearer('made-up') })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: { authorization: 'Basic abc' } })).statusCode).toBe(401);
  });

  it('the password is stored as a salted hash, never as text', async () => {
    const player = await createLoginPlayer(pool);
    const { rows } = await pool.query('SELECT password_hash FROM players WHERE id = $1', [player.id]);
    expect(rows[0].password_hash).not.toContain(player.password);
    expect(rows[0].password_hash).toMatch(/^scrypt\$/);
  });

  it('there is no sign-up route', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/auth/register', payload: {} })).statusCode).toBe(404);
  });

  it('hashing: right password passes, wrong fails, same password gives different hashes', () => {
    const one = hashPassword('secret');
    expect(verifyPassword('secret', one)).toBe(true);
    expect(verifyPassword('Secret', one)).toBe(false);
    expect(hashPassword('secret')).not.toBe(one);
    expect(verifyPassword('secret', 'garbage')).toBe(false);
  });
});
