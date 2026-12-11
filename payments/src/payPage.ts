import type { PaymentSession } from './sessions.js';

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 28rem; margin: 3rem auto; padding: 0 1rem; color: #1b1f24; }
    .card { border: 1px solid #d0d7de; border-radius: 8px; padding: 1.5rem; }
    .banner { background: #fff8c5; border: 1px solid #d4a72c; border-radius: 6px; padding: .5rem .75rem; font-size: .85rem; }
    button { font-size: 1rem; padding: .6rem 1.2rem; border-radius: 6px; border: 1px solid #1b1f24; cursor: pointer; margin-right: .5rem; }
    .ok { background: #1a7f37; color: white; border-color: #1a7f37; }
    .fail { background: #cf222e; color: white; border-color: #cf222e; }
    .muted { color: #57606a; font-size: .85rem; }
  </style>
</head>
<body>
  <p class="banner">Mock payment provider. No real money moves.</p>
  <div class="card">${body}</div>
</body>
</html>`;
}

function formatAmount(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function payPageHtml(session: PaymentSession): string {
  const resend = session.lastWebhook
    ? `<hr>
       <p class="muted">Last result sent: <strong>${escapeHtml(session.lastWebhook.result)}</strong>
          (event ${escapeHtml(session.lastWebhook.eventId)}).</p>
       <form method="post" action="/pay/${session.id}/resend">
         <button type="submit">Send the same webhook again</button>
       </form>`
    : '';
  return page(
    'Pay',
    `<h1>Pay ${formatAmount(session.amountCents)}</h1>
     <p class="muted">Reservation ${escapeHtml(session.reservationId)}</p>
     <form method="post" action="/pay/${session.id}/succeed" style="display:inline">
       <button class="ok" type="submit">Pay (succeed)</button>
     </form>
     <form method="post" action="/pay/${session.id}/fail" style="display:inline">
       <button class="fail" type="submit">Fail the payment</button>
     </form>
     ${resend}`,
  );
}

export function messagePageHtml(title: string, message: string, backHref?: string): string {
  const back = backHref ? `<p><a href="${escapeHtml(backHref)}">Back</a></p>` : '';
  return page(title, `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>${back}`);
}
