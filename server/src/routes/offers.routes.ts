import { idSchema, offerListQuerySchema } from '@dropvault/shared';
import type { FastifyInstance } from 'fastify';
import { InvalidRequestError, NotFoundError } from '../errors.js';
import type { OffersService } from '../services/offers.service.js';

export function registerOfferRoutes(app: FastifyInstance, deps: { offers: OffersService }): void {
  app.get('/api/offers', async (request) => {
    const query = offerListQuerySchema.safeParse(request.query);
    if (!query.success) throw new InvalidRequestError('One of the filters is not valid.');
    return deps.offers.list(query.data);
  });

  app.get<{ Params: { id: string } }>('/api/offers/:id', async (request) => {
    // An id that is not a UUID cannot exist.
    if (!idSchema.safeParse(request.params.id).success) throw new NotFoundError('Offer not found.');
    return deps.offers.get(request.params.id);
  });

  app.get('/api/games', async () => deps.offers.games());
}
