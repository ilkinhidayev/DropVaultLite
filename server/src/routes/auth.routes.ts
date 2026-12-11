import { loginBodySchema } from '@dropvault/shared';
import type { FastifyInstance } from 'fastify';
import { InvalidRequestError } from '../errors.js';
import { playerOf, type RequireAuth } from '../plugins/auth.js';
import type { AuthService } from '../services/auth.service.js';

export function registerAuthRoutes(app: FastifyInstance, deps: { auth: AuthService; requireAuth: RequireAuth }): void {
  app.post('/api/auth/login', async (request) => {
    const body = loginBodySchema.safeParse(request.body);
    if (!body.success) throw new InvalidRequestError('Username and password are required.');
    return deps.auth.login(body.data.username, body.data.password);
  });

  app.get('/api/me', { preHandler: deps.requireAuth }, async (request) => {
    return { player: playerOf(request) };
  });
}
