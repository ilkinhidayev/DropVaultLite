import type { WebhookBody } from '@dropvault/shared';

/** Calls the shop's webhook over real HTTP. Throws if the shop is unreachable or answers with an error. */
export async function sendWebhook(url: string, body: WebhookBody): Promise<void> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`The shop answered ${response.status}`);
}
