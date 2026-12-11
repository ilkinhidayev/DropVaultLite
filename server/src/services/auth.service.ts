import { randomBytes } from 'node:crypto';
import type { LoginResponse, Player } from '@dropvault/shared';
import type { Clock } from '../clock.js';
import type { Pool } from '../db/pool.js';
import * as players from '../db/players.repo.js';
import { UnauthorizedError } from '../errors.js';
import { verifyPassword } from '../password.js';

export interface AuthDeps {
  pool: Pool;
  clock: Clock;
}

export function createAuthService({ pool, clock }: AuthDeps) {
  /** Checks the password and starts a session. Wrong user and wrong password give the same error. */
  async function login(username: string, password: string): Promise<LoginResponse> {
    const player = await players.findPlayerByUsername(pool, username);
    if (!player || !verifyPassword(password, player.passwordHash)) {
      throw new UnauthorizedError('Wrong username or password.');
    }
    const token = randomBytes(32).toString('hex');
    await players.insertSession(pool, token, player.id, clock.now());
    return { token, player: { id: player.id, username: player.username, displayName: player.displayName } };
  }

  /** The player for a session token, or null. */
  function authenticate(token: string): Promise<Player | null> {
    return players.findPlayerByToken(pool, token);
  }

  return { login, authenticate };
}

export type AuthService = ReturnType<typeof createAuthService>;
