import { randomUUID } from 'node:crypto';
import { WEBHOOK_RESULTS, type WebhookBody, type WebhookResult } from '@dropvault/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { messagePageHtml, payPageHtml } from './payPage.js';
import { createSessionStore, type PaymentSession } from './sessions.js';
import { sendWebhook } from './webhookClient.js';

export interface PaymentsDeps {
  /** The address the player's browser uses to reach this service. Used to build the pay page link. */
  publicUrl: string;
  logger?: boolean;
}

const createSessionBody = z.object({
  reservationId: z.uuid(),
  amountCents: z.number().int().positive(),
  webhookUrl: z.url(),
  returnUrl: z.url(),
});

const resultByAction: Record<string, WebhookResult> = { succeed: WEBHOOK_RESULTS[0], fail: WEBHOOK_RESULTS[1] };

/** The mock payment provider: a fake pay page, and a webhook sent to the shop after the player chooses. */
export function buildPaymentsApp({ publicUrl, logger = false }: PaymentsDeps): FastifyInstance {
  const app = Fastify({ logger });
  const sessions = createSessionStore();

  // The pay page buttons are plain HTML forms. Accept their content type and ignore the (empty) body.
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_request, _body, done) => {
    done(null, {});
  });

  app.get('/health', async () => ({ status: 'ok' }));

  // Called by the shop's backend to start a payment.
  app.post('/sessions', async (request, reply) => {
    const body = createSessionBody.safeParse(request.body);
    if (!body.success) return reply.status(400).send({ error: 'Invalid session request.' });
    const session = sessions.create(body.data);
    return reply.status(201).send({ sessionId: session.id, payUrl: `${publicUrl}/pay/${session.id}` });
  });

  // The fake pay page.
  app.get<{ Params: { id: string } }>('/pay/:id', async (request, reply) => {
    const session = sessions.get(request.params.id);
    if (!session) return reply.status(404).type('text/html').send(messagePageHtml('Not found', 'Unknown payment.'));
    return reply.type('text/html').send(payPageHtml(session));
  });

  // The player chose an outcome: tell the shop with a webhook, then send the browser back.
  app.post<{ Params: { id: string; action: string } }>('/pay/:id/:action', async (request, reply) => {
    const session = sessions.get(request.params.id);
    if (!session) return reply.status(404).type('text/html').send(messagePageHtml('Not found', 'Unknown payment.'));

    if (request.params.action === 'resend') {
      return resend(session, reply, `/pay/${session.id}`);
    }
    const result = resultByAction[request.params.action];
    if (!result) return reply.status(404).type('text/html').send(messagePageHtml('Not found', 'Unknown action.'));

    // A new event id for every outcome. A repeat of this same webhook reuses it (see resend).
    const webhook: WebhookBody = { eventId: `evt_${randomUUID()}`, reservationId: session.reservationId, result };
    session.lastWebhook = webhook;
    try {
      await sendWebhook(session.webhookUrl, webhook);
    } catch (error) {
      request.log.error(error);
      return reply
        .status(502)
        .type('text/html')
        .send(messagePageHtml('Could not reach the shop', 'The payment result could not be delivered.', `/pay/${session.id}`));
    }
    return reply.redirect(session.returnUrl, 303);
  });

  // JSON version of "send the same webhook again", to demo duplicates.
  app.post<{ Params: { id: string } }>('/sessions/:id/resend', async (request, reply) => {
    const session = sessions.get(request.params.id);
    if (!session) return reply.status(404).send({ error: 'Unknown session.' });
    if (!session.lastWebhook) return reply.status(409).send({ error: 'Nothing to resend yet.' });
    try {
      await sendWebhook(session.webhookUrl, session.lastWebhook);
    } catch {
      return reply.status(502).send({ error: 'Could not reach the shop.' });
    }
    return { resent: true, eventId: session.lastWebhook.eventId };
  });

  async function resend(session: PaymentSession, reply: import('fastify').FastifyReply, backHref: string) {
    if (!session.lastWebhook) {
      return reply.status(409).type('text/html').send(messagePageHtml('Nothing to resend', 'Pay or fail first.', backHref));
    }
    try {
      await sendWebhook(session.webhookUrl, session.lastWebhook);
    } catch {
      return reply.status(502).type('text/html').send(messagePageHtml('Could not reach the shop', 'Try again.', backHref));
    }
    return reply
      .type('text/html')
      .send(messagePageHtml('Webhook sent again', `Same event id: ${session.lastWebhook.eventId}`, backHref));
  }

  return app;
}
