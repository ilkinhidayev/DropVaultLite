import Fastify, { type FastifyInstance } from 'fastify';
import type { Clock } from './clock.js';
import type { Config } from './config.js';
import type { Pool } from './db/pool.js';
import { createRequireAuth } from './plugins/auth.js';
import { registerErrorHandler } from './plugins/errors.js';
import { registerAuthRoutes } from './routes/auth.routes.js';
import { registerOfferRoutes } from './routes/offers.routes.js';
import { registerPurchaseRoutes } from './routes/purchases.routes.js';
import { registerReservationRoutes } from './routes/reservations.routes.js';
import { registerWebhookRoutes } from './routes/webhooks.routes.js';
import { createAuthService } from './services/auth.service.js';
import { createInventoryService } from './services/inventory.service.js';
import { createOffersService } from './services/offers.service.js';
import { createPurchasesService } from './services/purchases.service.js';
import { createWebhookService } from './services/webhook.service.js';

export interface AppDeps {
  pool: Pool;
  /** All code reads time from this clock, so tests can pass a fake one. */
  clock: Clock;
  config: Config;
  logger?: boolean;
}

/** Builds the API. Everything it needs comes in through `deps`, so tests can build it with a fake clock. */
export function buildApp({ pool, clock, config, logger = false }: AppDeps): FastifyInstance {
  const app = Fastify({ logger });
  app.decorateRequest('player', null);
  registerErrorHandler(app);

  const auth = createAuthService({ pool, clock });
  const requireAuth = createRequireAuth(auth);
  const inventory = createInventoryService({ pool, clock, holdMinutes: config.holdMinutes });
  const webhooks = createWebhookService({ pool, clock, inventory });
  const offers = createOffersService({ pool, clock });
  const purchases = createPurchasesService({ pool, clock });

  registerAuthRoutes(app, { auth, requireAuth });
  registerOfferRoutes(app, { offers });
  registerReservationRoutes(app, { inventory, purchases, requireAuth, clock });
  registerPurchaseRoutes(app, { purchases, requireAuth });
  registerWebhookRoutes(app, { webhooks });

  return app;
}
