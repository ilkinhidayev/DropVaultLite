import type { Offer, PurchaseStatus, ReservationResponse } from '@dropvault/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { AuthProvider } from '../src/hooks/useAuth';

export const SERVER_NOW = '2026-12-11T12:00:00.000Z';
export const ID = '5b0c1d2e-3f40-4a51-8b62-7c73d84e95f0';

export interface FakeReply {
  status?: number;
  body: unknown;
}
export type Handler = (url: string, init: RequestInit | undefined) => FakeReply | undefined;

/** Replaces fetch. Records every call. A handler returns a reply for the calls it knows about. */
export function stubFetch(handler: Handler) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const reply = handler(url, init) ?? { status: 404, body: { error: { code: 'not_found', message: 'Not found.' } } };
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { 'content-type': 'application/json' } });
    }),
  );
  return calls;
}

export const apiError = (status: number, code: string, message: string): FakeReply => ({ status, body: { error: { code, message } } });

export function makeOffer(change: Partial<Offer> = {}): Offer {
  return {
    id: ID,
    gameId: ID,
    gameName: 'Starforge Online',
    name: 'Nebula Armor',
    category: 'skin',
    priceCents: 1299,
    opensAt: '2026-12-11T10:00:00.000Z',
    stockTotal: 10,
    available: 4,
    ...change,
  };
}

export function makeReservation(purchaseStatus: PurchaseStatus = 'pending', change: Partial<ReservationResponse['reservation']> = {}): ReservationResponse {
  const status = purchaseStatus === 'pending' ? 'active' : purchaseStatus === 'refund_needed' ? 'expired' : purchaseStatus;
  return {
    reservation: { id: ID, offerId: ID, quantity: 2, status, createdAt: SERVER_NOW, expiresAt: '2026-12-11T12:05:00.000Z', ...change },
    purchaseStatus,
    serverNow: SERVER_NOW,
  };
}

export function renderApp(ui: ReactElement, options: { route?: string; path?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const route = options.route ?? '/';
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider>
          <Routes>
            <Route path={options.path ?? '*'} element={ui} />
            <Route path="/login" element={<p>login page</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
