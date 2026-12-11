# DropVault Lite

A small store for limited in-game offer drops. A drop has a fixed number of units and opens at a set time. A player reserves 1 to 3 units for 5 minutes, pays on a mock payment page, and the purchase is confirmed only by the payment webhook. Stock stays correct when 200 requests arrive at once.

Stack: React + TypeScript (Vite), Node.js + TypeScript (Fastify), PostgreSQL, Zod, Vitest, TanStack Query. Everything runs with Docker.

## Run it

```
docker compose up --build
```

Then open **http://localhost:8080**. (The first start builds the images and fills the database with demo data.)

- Web app: http://localhost:8080
- API: http://localhost:3000/api (health: `/api/health`)
- Mock payment provider: http://localhost:4000

## Test logins

| Username | Password |
|---|---|
| `alice` | `password123` |
| `bob` | `password123` |

Browsing offers needs no login. Reserving, paying and "My purchases" need one.

## Try the demo

1. Open the offers page. Two drops are "opening soon" (about 2 and 5 minutes after the data was created). Watch a countdown reach zero: the drop opens by itself.
2. Log in as `alice`, reserve 1 to 3 units of an open offer. A "reservation ends in" countdown starts.
3. Press **Pay**. On the mock provider page press **Pay (succeed)**. You come back to the shop and the status turns **Confirmed** (only because the server received the webhook).
4. On the pay page, press **Send the same webhook again**. Nothing changes: still one order.
5. Reserve and wait 5 minutes: the status becomes **Expired** and the units are free for other players. If you pay after that, the purchase is confirmed only if the units are still free; otherwise it shows **Paid, needs refund**.
6. Log in as `bob`: **My purchases** shows only bob's purchases.

## Tests

```
npm install                       # once, on your machine
docker compose up -d db --wait    # the tests need the database
npm test                          # all tests: shared, server, payments, web
npm run typecheck
```

Or inside Docker: `docker compose run --rm server npm test`.

The two tests the brief requires are in `server/test/required/`:
- `no-oversell.test.ts`: 200 parallel reservations on a 20-unit offer give exactly 20 successes, directly and through the HTTP route; stock never goes below zero and `sold + reserved` never exceeds the stock.
- `expiry-and-duplicate-webhook.test.ts`: expired units come back with a controlled clock (no real waiting), and a webhook delivered twice gives one order.

## Reset the demo data

```
docker compose run --rm server npm run reseed
```

This deletes everything and seeds again, so the "opens in a few minutes" drops are fresh.

## Settings

Copy `.env.example` to `.env` to change them. `HOLD_MINUTES` (default 5) is how long a reservation holds its units.

## Where things are

- `docs/`: brief, requirements, architecture, build plan. `DECISIONS.md`: the three key decisions (stock, expiry, webhooks). `AI_LOG.md`: the conversation log. `CLAUDE.md`: working rules.
- `shared/`: types and Zod schemas used by every part.
- `server/`: routes (read request, call a service) → `services/` (rules) → `db/` (all SQL). All stock logic is only in `inventory.service.ts` and `inventory.repo.ts`.
- `payments/`: the mock payment provider (separate service, calls the webhook over real HTTP).
- `web/`: the React app.

## What we cut

The brief lists these as optional; none is built:
- Webhook signature / shared-secret check. The webhook endpoint accepts any caller.
- Live stock for other players (the offers list refreshes every 15 seconds and when a countdown ends, but there is no push).
- Per-player purchase limit (a player can make several reservations on one offer).
- QR code on the receipt.
- Admin page.
- Caching notes.

Also not built, on purpose: real payments and refunds (a "Paid, needs refund" order is only recorded), sign-up, password reset, session expiry (a login token stays valid until the database is reset), and a UI polish pass (the UI is plain but every flow works).
