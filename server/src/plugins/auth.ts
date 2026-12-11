import type { Player } from '@dropvault/shared';
import type { FastifyRequest } from 'fastify';
import { UnauthorizedError } from '../errors.js';
import type { AuthService } from '../services/auth.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** The logged-in player. Set by `requireAuth`; null on public routes. */
    player: Player | null;
  }
}

/** A route hook: reads `Authorization: Bearer <token>` and sets `request.player`, or answers 401. */
export function createRequireAuth(auth: AuthService) {
  return async function requireAuth(request: FastifyRequest): Promise<void> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
    const player = token ? await auth.authenticate(token) : null;
    if (!player) throw new UnauthorizedError();
    request.player = player;
  };
}

export type RequireAuth = ReturnType<typeof createRequireAuth>;

/** The player of an authenticated request. Players always come from the session token, never from the request. */
export function playerOf(request: FastifyRequest): Player {
  if (!request.player) throw new UnauthorizedError();
  return request.player;
}
