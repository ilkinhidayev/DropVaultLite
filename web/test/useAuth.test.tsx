import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { tokenStore } from '../src/api/client';
import { AuthProvider, useAuth } from '../src/hooks/useAuth';
import { ID, apiError, stubFetch } from './helpers';

const player = { id: ID, username: 'alice', displayName: 'Alice' };

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

describe('useAuth', () => {
  it('starts logged out', () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.player).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('login stores the token and the player; logout clears both', async () => {
    stubFetch((url) => (url === '/api/auth/login' ? { body: { token: 'tok-1', player } } : undefined));
    const { result } = renderHook(() => useAuth(), { wrapper });

    await act(() => result.current.login('alice', 'pw'));
    expect(result.current.player).toEqual(player);
    expect(tokenStore.get()).toBe('tok-1');

    act(() => result.current.logout());
    expect(result.current.player).toBeNull();
    expect(tokenStore.get()).toBeNull();
  });

  it('a failed login keeps the player logged out and throws the server message', async () => {
    stubFetch(() => apiError(401, 'unauthorized', 'Wrong username or password.'));
    const { result } = renderHook(() => useAuth(), { wrapper });
    await expect(act(() => result.current.login('alice', 'bad'))).rejects.toThrow('Wrong username or password.');
    expect(result.current.player).toBeNull();
    expect(tokenStore.get()).toBeNull();
  });

  it('restores the player from a saved token', async () => {
    tokenStore.set('saved');
    const calls = stubFetch((url) => (url === '/api/me' ? { body: { player } } : undefined));
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.player).toEqual(player);
    expect((calls[0]!.init!.headers as Record<string, string>).authorization).toBe('Bearer saved');
  });

  it('forgets a saved token the server no longer accepts', async () => {
    tokenStore.set('old');
    stubFetch(() => apiError(401, 'unauthorized', 'Please log in.'));
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.player).toBeNull();
    expect(tokenStore.get()).toBeNull();
  });
});
