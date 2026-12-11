// The only place in the web app that calls the server. Types and response checks come from `shared`.

import {
  apiErrorSchema,
  checkoutResponseSchema,
  gameListResponseSchema,
  loginResponseSchema,
  offerListResponseSchema,
  offerResponseSchema,
  playerSchema,
  purchaseListResponseSchema,
  reservationResponseSchema,
  type CheckoutResponse,
  type ErrorCode,
  type GameListResponse,
  type LoginResponse,
  type OfferListResponse,
  type OfferResponse,
  type Player,
  type PurchaseListResponse,
  type ReservationResponse,
} from '@dropvault/shared';
import { z } from 'zod';

/** An error reply from the server, with the code from `shared`. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ErrorCode | 'network_error';
  constructor(status: number, code: ErrorCode | 'network_error', message: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

/** What the offers page lets the player choose. Empty text means "no filter". */
export interface OfferFiltersInput {
  search: string;
  gameId: string;
  category: string;
  openFrom: string;
  openTo: string;
  liveOnly: boolean;
}

export const EMPTY_FILTERS: OfferFiltersInput = {
  search: '',
  gameId: '',
  category: '',
  openFrom: '',
  openTo: '',
  liveOnly: false,
};

/** Builds the query string. Filters are sent to the server; the web app never filters on its own. */
export function offersQuery(filters: OfferFiltersInput): string {
  const params = new URLSearchParams();
  if (filters.search.trim()) params.set('search', filters.search.trim());
  if (filters.gameId) params.set('gameId', filters.gameId);
  if (filters.category) params.set('category', filters.category);
  if (filters.openFrom) params.set('openFrom', filters.openFrom);
  if (filters.openTo) params.set('openTo', filters.openTo);
  if (filters.liveOnly) params.set('liveOnly', 'true');
  const text = params.toString();
  return text ? `?${text}` : '';
}

const TOKEN_KEY = 'dropvault.token';

export const tokenStore = {
  get: (): string | null => localStorage.getItem(TOKEN_KEY),
  set: (token: string): void => localStorage.setItem(TOKEN_KEY, token),
  clear: (): void => localStorage.removeItem(TOKEN_KEY),
};

export interface ClientOptions {
  getToken: () => string | null;
  /** Called when the server says the session is not valid (401) on a request that had a token. */
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
}

export function createApiClient({ getToken, onUnauthorized, fetchImpl }: ClientOptions) {
  async function request<T>(method: string, path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
    const token = getToken();
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;

    let response: Response;
    try {
      response = await (fetchImpl ?? fetch)(`/api${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiRequestError(0, 'network_error', 'Could not reach the server.');
    }

    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const parsed = apiErrorSchema.safeParse(data);
      if (response.status === 401 && token) onUnauthorized?.();
      if (parsed.success) throw new ApiRequestError(response.status, parsed.data.error.code, parsed.data.error.message);
      throw new ApiRequestError(response.status, 'invalid_request', 'Something went wrong.');
    }
    return schema.parse(data);
  }

  return {
    login: (username: string, password: string): Promise<LoginResponse> =>
      request('POST', '/auth/login', loginResponseSchema, { username, password }),
    me: async (): Promise<Player> => (await request('GET', '/me', z.object({ player: playerSchema }))).player,
    games: (): Promise<GameListResponse> => request('GET', '/games', gameListResponseSchema),
    offers: (filters: OfferFiltersInput): Promise<OfferListResponse> =>
      request('GET', `/offers${offersQuery(filters)}`, offerListResponseSchema),
    offer: (id: string): Promise<OfferResponse> => request('GET', `/offers/${id}`, offerResponseSchema),
    reserve: (offerId: string, quantity: number): Promise<ReservationResponse> =>
      request('POST', '/reservations', reservationResponseSchema, { offerId, quantity }),
    reservation: (id: string): Promise<ReservationResponse> =>
      request('GET', `/reservations/${id}`, reservationResponseSchema),
    checkout: (reservationId: string): Promise<CheckoutResponse> =>
      request('POST', `/reservations/${reservationId}/checkout`, checkoutResponseSchema),
    purchases: (): Promise<PurchaseListResponse> => request('GET', '/purchases', purchaseListResponseSchema),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** Set by the auth provider so that an expired session logs the player out. */
let unauthorizedHandler: (() => void) | undefined;
export function setUnauthorizedHandler(handler: (() => void) | undefined): void {
  unauthorizedHandler = handler;
}

export const api: ApiClient = createApiClient({
  getToken: tokenStore.get,
  onUnauthorized: () => unauthorizedHandler?.(),
});
