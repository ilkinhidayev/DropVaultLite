import { createReservationBodySchema, idSchema } from '@dropvault/shared';
import type { FastifyInstance } from 'fastify';
import type { Clock } from '../clock.js';
import { InvalidQuantityError, InvalidRequestError, NotFoundError } from '../errors.js';
import { playerOf, type RequireAuth } from '../plugins/auth.js';
import type { InventoryService } from '../services/inventory.service.js';
import { toReservationResponse, type PurchasesService } from '../services/purchases.service.js';

interface Deps {
  inventory: InventoryService;
  purchases: PurchasesService;
  requireAuth: RequireAuth;
  clock: Clock;
}

export function registerReservationRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/api/reservations', { preHandler: deps.requireAuth }, async (request, reply) => {
    const body = createReservationBodySchema.safeParse(request.body);
    if (!body.success) {
      const badQuantity = body.error.issues.some((issue) => issue.path[0] === 'quantity');
      throw badQuantity ? new InvalidQuantityError() : new InvalidRequestError('An offer and a quantity are required.');
    }
    const reservation = await deps.inventory.reserve(playerOf(request).id, body.data.offerId, body.data.quantity);
    const response = toReservationResponse({ ...reservation, reservationStatus: reservation.status, orderStatus: null }, deps.clock.now());
    return reply.status(201).send(response);
  });

  app.get<{ Params: { id: string } }>('/api/reservations/:id', { preHandler: deps.requireAuth }, async (request) => {
    if (!idSchema.safeParse(request.params.id).success) throw new NotFoundError('Reservation not found.');
    return deps.purchases.getReservation(playerOf(request).id, request.params.id);
  });
}
