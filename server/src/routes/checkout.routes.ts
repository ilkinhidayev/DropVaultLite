import { idSchema } from '@dropvault/shared';
import type { FastifyInstance } from 'fastify';
import { NotFoundError } from '../errors.js';
import { playerOf, type RequireAuth } from '../plugins/auth.js';
import type { CheckoutService } from '../services/checkout.service.js';

export function registerCheckoutRoutes(app: FastifyInstance, deps: { checkout: CheckoutService; requireAuth: RequireAuth }): void {
  app.post<{ Params: { id: string } }>('/api/reservations/:id/checkout', { preHandler: deps.requireAuth }, async (request) => {
    if (!idSchema.safeParse(request.params.id).success) throw new NotFoundError('Reservation not found.');
    return deps.checkout.start(playerOf(request).id, request.params.id);
  });
}
