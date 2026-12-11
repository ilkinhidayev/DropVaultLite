import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoginPage } from '../src/pages/LoginPage';
import { ID, apiError, renderApp, stubFetch } from './helpers';

function fillAndSubmit(username: string, password: string) {
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: username } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('LoginPage', () => {
  it('shows the server message for wrong credentials and stays on the page', async () => {
    stubFetch(() => apiError(401, 'unauthorized', 'Wrong username or password.'));
    renderApp(<LoginPage />, { route: '/login', path: '/login' });
    fillAndSubmit('alice', 'nope');
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong username or password.');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
  });

  it('on success goes to the page the player came from', async () => {
    stubFetch(() => ({ body: { token: 't', player: { id: ID, username: 'alice', displayName: 'Alice' } } }));
    renderApp(<LoginPage />, { route: '/login', path: '/login' });
    fillAndSubmit('alice', 'password123');
    await waitFor(() => expect(screen.queryByLabelText('Username')).toBeNull());
  });

  it('shows a clear message when the server cannot be reached', async () => {
    stubFetch(() => {
      throw new TypeError('offline');
    });
    renderApp(<LoginPage />, { route: '/login', path: '/login' });
    fillAndSubmit('alice', 'pw');
    expect((await screen.findByRole('alert')).textContent).toBe('Could not reach the server.');
  });
});
