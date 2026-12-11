import { randomUUID } from 'node:crypto';
import type { WebhookBody } from '@dropvault/shared';

export interface PaymentSession {
  id: string;
  reservationId: string;
  amountCents: number;
  /** Where the shop wants the webhook. */
  webhookUrl: string;
  /** Where the player's browser goes after paying. */
  returnUrl: string;
  /** The last webhook sent, kept so it can be sent again (to demo duplicates). */
  lastWebhook: WebhookBody | null;
}

/** Sessions live in memory only. This is a mock. */
export function createSessionStore() {
  const sessions = new Map<string, PaymentSession>();

  return {
    create(data: Omit<PaymentSession, 'id' | 'lastWebhook'>): PaymentSession {
      const session: PaymentSession = { ...data, id: randomUUID(), lastWebhook: null };
      sessions.set(session.id, session);
      return session;
    },
    get(id: string): PaymentSession | undefined {
      return sessions.get(id);
    },
  };
}

export type SessionStore = ReturnType<typeof createSessionStore>;
