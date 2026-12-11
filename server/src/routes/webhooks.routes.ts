import { webhookBodySchema } from '@dropvault/shared';
import type { FastifyInstance } from 'fastify';
import { InvalidRequestError } from '../errors.js';
import type { WebhookService } from '../services/webhook.service.js';

export function registerWebhookRoutes(app: FastifyInstance, deps: { webhooks: WebhookService }): void {
  // Called by the payment provider, not by a player, so there is no login here.
  // A valid webhook always gets 200, even a duplicate or one that is ignored.
  app.post('/api/webhooks/payments', async (request) => {
    const body = webhookBodySchema.safeParse(request.body);
    if (!body.success) throw new InvalidRequestError('The webhook body is not valid.');
    const outcome = await deps.webhooks.handle(body.data);
    return { outcome };
  });
}
