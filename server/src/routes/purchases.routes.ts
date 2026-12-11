import type { FastifyInstance } from 'fastify';
import { playerOf, type RequireAuth } from '../plugins/auth.js';
import type { PurchasesService } from '../services/purchases.service.js';

export function registerPurchaseRoutes(
  app: FastifyInstance,
  deps: { purchases: PurchasesService; requireAuth: RequireAuth },
): void {
  // The player always comes from the session token. No parameter can select another player.
  app.get('/api/purchases', { preHandler: deps.requireAuth }, async (request) => {
    return deps.purchases.list(playerOf(request).id);
  });
}
