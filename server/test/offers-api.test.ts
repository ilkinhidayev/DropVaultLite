import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, createLoginPlayer, bearer, type TestPlayer } from './helpers/api.js';
import { createTestPool } from './helpers/db.js';
import { createGame, createOffer } from './helpers/factories.js';

// Offers all belong to one fresh game, so filtering by that game leaves other tests' data out.
describe('Offers API (FR-3, FR-4, FR-5)', () => {
  const pool = createTestPool(5);
  const { app, clock } = createTestApp(pool);
  const word = randomUUID().slice(0, 8);
  let gameId: string;
  let player: TestPlayer;
  const ids: Record<string, string> = {};

  const at = (iso: string) => new Date(iso);
  const list = async (query = '') => {
    const reply = await app.inject({ method: 'GET', url: `/api/offers?gameId=${gameId}${query}` });
    return { status: reply.statusCode, body: reply.json() };
  };
  const names = async (query = '') => (await list(query)).body.offers.map((offer: { name: string }) => offer.name.replace(`${word} `, ''));

  beforeAll(async () => {
    gameId = await createGame(pool);
    const make = async (key: string, opensAt: string, o: { stock?: number; category?: 'skin' | 'bundle' | 'currency_pack'; price?: number } = {}) => {
      ids[key] = await createOffer(pool, { gameId, name: `${word} ${key}`, opensAt: at(opensAt), stockTotal: o.stock ?? 5, category: o.category ?? 'skin', priceCents: o.price ?? 500 });
    };
    await make('Dragon Skin', '2026-12-10T10:00:00Z', { category: 'skin' });
    await make('Gold Pack', '2026-12-11T09:00:00Z', { category: 'currency_pack', stock: 1 });
    await make('Hero Bundle', '2026-12-11T18:00:00Z', { category: 'bundle' });
    await make('Future Skin', '2026-12-20T00:00:00Z', { category: 'skin' });
    player = await createLoginPlayer(pool, app);
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('lists offers without a login, with serverNow, in opening order', async () => {
    const { status, body } = await list();
    expect(status).toBe(200);
    expect(body.serverNow).toBe('2026-12-11T12:00:00.000Z');
    expect(await names()).toEqual(['Dragon Skin', 'Gold Pack', 'Hero Bundle', 'Future Skin']);
    expect(body.offers[0]).toMatchObject({ gameId, category: 'skin', priceCents: 500, stockTotal: 5, available: 5, opensAt: '2026-12-10T10:00:00.000Z' });
  });

  it('searches by name, ignoring case, and treats % and _ as plain characters', async () => {
    expect(await names('&search=dragon')).toEqual(['Dragon Skin']);
    expect(await names('&search=SKIN')).toEqual(['Dragon Skin', 'Future Skin']);
    expect(await names('&search=%25')).toEqual([]);
    expect(await names('&search=_')).toEqual([]);
  });

  it('filters by category and by game', async () => {
    expect(await names('&category=bundle')).toEqual(['Hero Bundle']);
    expect(await names('&category=currency_pack')).toEqual(['Gold Pack']);
    const other = await app.inject({ method: 'GET', url: `/api/offers?gameId=${await createGame(pool)}` });
    expect(other.json().offers).toEqual([]);
  });

  it('filters by opening date: whole days, both ends included', async () => {
    expect(await names('&openFrom=2026-12-11')).toEqual(['Gold Pack', 'Hero Bundle', 'Future Skin']);
    expect(await names('&openTo=2026-12-11')).toEqual(['Dragon Skin', 'Gold Pack', 'Hero Bundle']);
    expect(await names('&openFrom=2026-12-11&openTo=2026-12-11')).toEqual(['Gold Pack', 'Hero Bundle']);
    expect(await names('&openFrom=2026-12-21')).toEqual([]);
  });

  it('"live only" shows only drops that are open now', async () => {
    expect(await names('&liveOnly=true')).toEqual(['Dragon Skin', 'Gold Pack']);
    clock.advanceMinutes(7 * 60); // 19:00: the evening drop is now open
    expect(await names('&liveOnly=true')).toEqual(['Dragon Skin', 'Gold Pack', 'Hero Bundle']);
    clock.set('2026-12-11T12:00:00Z');
  });

  it('combines filters', async () => {
    expect(await names('&search=skin&liveOnly=true')).toEqual(['Dragon Skin']);
    expect(await names('&search=skin&category=bundle')).toEqual([]);
    expect(await names('&category=skin&openFrom=2026-12-15')).toEqual(['Future Skin']);
  });

  it('refuses a bad filter with 400', async () => {
    for (const query of ['category=weapon', 'gameId=abc', 'openFrom=yesterday', 'liveOnly=maybe']) {
      const reply = await app.inject({ method: 'GET', url: `/api/offers?${query}` });
      expect(reply.statusCode, query).toBe(400);
      expect(reply.json().error.code).toBe('invalid_request');
    }
  });

  it('an upcoming drop shows all its units; a sold-out live drop stays listed with 0 available', async () => {
    const [first] = (await list()).body.offers;
    expect(first.available).toBe(5);
    expect((await list('&search=future')).body.offers[0].available).toBe(5);
    await app.inject({ method: 'POST', url: '/api/reservations', headers: bearer(player.token), payload: { offerId: ids['Gold Pack'], quantity: 1 } });
    const sold = (await list('&search=gold')).body.offers[0];
    expect(sold).toMatchObject({ name: `${word} Gold Pack`, available: 0, stockTotal: 1 });
  });

  it('units come back in the list when a hold runs out, with nobody doing anything', async () => {
    expect((await list('&search=gold')).body.offers[0].available).toBe(0);
    clock.advanceMinutes(5);
    expect((await list('&search=gold')).body.offers[0].available).toBe(1);
  });

  it('gets one offer, and 404 for an unknown or malformed id', async () => {
    const ok = await app.inject({ method: 'GET', url: `/api/offers/${ids['Hero Bundle']}` });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().offer.name).toBe(`${word} Hero Bundle`);
    expect(ok.json().serverNow).toBeTruthy();
    expect((await app.inject({ method: 'GET', url: '/api/offers/11111111-1111-4111-8111-111111111111' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/offers/abc' })).statusCode).toBe(404);
  });

  it('lists the games', async () => {
    const reply = await app.inject({ method: 'GET', url: '/api/games' });
    expect(reply.statusCode).toBe(200);
    expect(reply.json().games.map((g: { id: string }) => g.id)).toContain(gameId);
  });

  it('sends a search with an SQL injection attempt safely', async () => {
    const reply = await app.inject({ method: 'GET', url: `/api/offers?gameId=${gameId}&search=${encodeURIComponent("'; DROP TABLE offers; --")}` });
    expect(reply.statusCode).toBe(200);
    expect(reply.json().offers).toEqual([]);
    expect((await pool.query('SELECT 1 FROM offers LIMIT 1')).rowCount).toBe(1);
  });
});
