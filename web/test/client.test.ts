import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError, EMPTY_FILTERS, createApiClient, offersQuery } from '../src/api/client';
import { ID, SERVER_NOW } from './helpers';

function fakeFetch(status: number, body: unknown) {
  return vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
}

describe('API client', () => {
  it('sends the session token in the Authorization header', async () => {
    const fetchImpl = fakeFetch(200, { purchases: [], serverNow: SERVER_NOW });
    await createApiClient({ getToken: () => 'abc', fetchImpl: fetchImpl as unknown as typeof fetch }).purchases();
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('/api/purchases');
    expect((init!.headers as Record<string, string>).authorization).toBe('Bearer abc');
  });

  it('sends no Authorization header when there is no token', async () => {
    const fetchImpl = fakeFetch(200, { games: [] });
    await createApiClient({ getToken: () => null, fetchImpl: fetchImpl as unknown as typeof fetch }).games();
    expect((fetchImpl.mock.calls[0]![1]!.headers as Record<string, string>).authorization).toBeUndefined();
  });

  it('sends a JSON body with the right content type', async () => {
    const fetchImpl = fakeFetch(200, { token: 't', player: { id: ID, username: 'a', displayName: 'A' } });
    await createApiClient({ getToken: () => null, fetchImpl: fetchImpl as unknown as typeof fetch }).login('alice', 'pw');
    const init = fetchImpl.mock.calls[0]![1]!;
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ username: 'alice', password: 'pw' });
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/json');
  });

  it('turns an error reply into an ApiRequestError with the shared code and message', async () => {
    const fetchImpl = fakeFetch(409, { error: { code: 'sold_out', message: 'Sold out.' } });
    const client = createApiClient({ getToken: () => 't', fetchImpl: fetchImpl as unknown as typeof fetch });
    const error = await client.reserve(ID, 1).catch((caught) => caught);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({ status: 409, code: 'sold_out', message: 'Sold out.' });
  });

  it('turns a network failure into a "network_error"', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('failed');
    });
    const error = await createApiClient({ getToken: () => null, fetchImpl: fetchImpl as unknown as typeof fetch }).games().catch((c) => c);
    expect(error).toMatchObject({ status: 0, code: 'network_error' });
  });

  it('a reply that is not the expected shape is refused', async () => {
    const fetchImpl = fakeFetch(200, { games: 'nope' });
    await expect(createApiClient({ getToken: () => null, fetchImpl: fetchImpl as unknown as typeof fetch }).games()).rejects.toThrow();
  });

  it('a 401 on a request with a token logs out; without a token it does not', async () => {
    const onUnauthorized = vi.fn();
    const reply = { error: { code: 'unauthorized', message: 'Please log in.' } };
    await createApiClient({ getToken: () => 't', onUnauthorized, fetchImpl: fakeFetch(401, reply) as unknown as typeof fetch }).purchases().catch(() => undefined);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    await createApiClient({ getToken: () => null, onUnauthorized, fetchImpl: fakeFetch(401, reply) as unknown as typeof fetch }).login('a', 'b').catch(() => undefined);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  describe('offer filters become the query string (the server does the filtering)', () => {
    it('no filters: no query', () => expect(offersQuery(EMPTY_FILTERS)).toBe(''));
    it('only the chosen filters are sent', () => {
      expect(offersQuery({ ...EMPTY_FILTERS, category: 'skin', liveOnly: true })).toBe('?category=skin&liveOnly=true');
    });
    it('sends every filter, trimming the search text', () => {
      const query = offersQuery({ search: '  dragon ', gameId: ID, category: 'bundle', openFrom: '2026-12-01', openTo: '2026-12-31', liveOnly: false });
      expect(new URLSearchParams(query)).toEqual(new URLSearchParams({ search: 'dragon', gameId: ID, category: 'bundle', openFrom: '2026-12-01', openTo: '2026-12-31' }));
    });
    it('a search made only of spaces is not sent', () => expect(offersQuery({ ...EMPTY_FILTERS, search: '   ' })).toBe(''));
  });
});
