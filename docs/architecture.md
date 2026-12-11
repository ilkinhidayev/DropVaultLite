# DropVault Lite — Architecture (draft for review)

Based on `requirements.md`. No code yet. Every pick below is a proposal until you approve it.

## 1. Stack

Fixed by the brief: React + TypeScript, Node.js + TypeScript. Fixed by you: everything runs with `docker compose`.

| Part | Options | Pick | Why |
|---|---|---|---|
| Backend framework | Fastify, Express, NestJS | **Fastify** | Small, fast, good TypeScript support, easy to test without a network (`inject`). Express is older and has weaker types. NestJS is too heavy for this size. |
| Database | PostgreSQL, SQLite, Redis | **PostgreSQL** | Real row locking and atomic updates under 200 parallel requests, plus CHECK constraints as a last line of defense. SQLite serializes all writes, so it would hide the concurrency question instead of answering it. Redis would be extra infrastructure and a second source of truth. |
| Database access | Plain SQL with `pg`, Kysely (typed query builder), Prisma | **Plain SQL with `pg`** | The stock update is one SQL statement, and we want it visible and easy to explain live. Prisma hides it and adds a code-generation step to Docker. Kysely is fine but adds a layer we do not need for about 7 tables. |
| Validation | Zod, TypeBox / JSON Schema, class-validator | **Zod** | One schema gives both the runtime check and the TypeScript type, and it works in the shared folder for server and web. class-validator needs decorators and classes. |
| Tests | Vitest, Jest, `node:test` | **Vitest** | Fast, TypeScript works out of the box, same tool on server and web. The two required tests run against a real PostgreSQL, not a mock, because the concurrency test is meaningless without one. |
| Frontend data loading | TanStack Query, plain `fetch` + `useEffect` hooks, SWR | **TanStack Query** | Gives loading and error states and refetching after an action (for example, after reserving) with little code. Plain `useEffect` fetching tends to get race conditions and duplicated loading code. |

Also fixed, no real alternatives worth a table: Vite for the web app, React Router, npm workspaces for the repo, a native `<input type="date">` for the date range (the brief allows any date picker), nginx to serve the built web app and pass `/api` to the server (so no CORS).

## 2. How stock stays correct (the core)

The risk: 200 requests ask for the last units at the same time and each one reads "units are available".

Options considered:
1. **One atomic conditional update, nothing else.** A single statement adds the quantity to `reserved` only if `reserved + sold + quantity <= stock_total` and the drop is open. Simple, but lazy expiry (section below) needs "release overdue holds" to happen before the check. Two dependent steps cannot be one safe statement, and two requests releasing the same holds could collide or deadlock.
2. **Lock the offer row first, then release overdue holds, then the conditional update (pick).** The lock lets one request at a time work on an offer. The conditional update and a CHECK constraint stay as extra protection.
3. Optimistic version number with retry. Under 200 parallel requests most attempts would fail and retry.
4. Redis counter or script. A second system that can disagree with the database.

Choice: option 2, in one short transaction at the default isolation level. Three layers protect the stock: the offer row lock, the conditional update, and a CHECK constraint on the offer (`reserved >= 0`, `sold >= 0`, `reserved + sold <= stock_total`). Only one module writes those counters (section 3), and the tests check an invariant.

**Reserve, step by step** (plain SQL sketch; `$now` always comes from our `Clock`):

```sql
BEGIN;

-- Step 0: lock the offer. Everyone else working on this offer waits here.
SELECT id FROM offers WHERE id = $offer FOR UPDATE;

-- Step 1: release holds whose time has passed (lazy expiry).
UPDATE reservations
   SET status = 'expired', resolved_at = $now
 WHERE offer_id = $offer AND status = 'active' AND expires_at <= $now
RETURNING quantity;
-- if rows came back, give those units back:
UPDATE offers SET reserved = reserved - $released_total WHERE id = $offer;

-- Step 2: take the units, only if they fit and the drop is open.
UPDATE offers
   SET reserved = reserved + $qty
 WHERE id = $offer
   AND opens_at <= $now
   AND reserved + sold + $qty <= stock_total
RETURNING reserved, sold, stock_total;
-- no row back: answer 409 (not_open or sold_out) and skip step 3.

-- Step 3: record the hold.
INSERT INTO reservations (offer_id, player_id, quantity, status, created_at, expires_at)
VALUES ($offer, $player, $qty, 'active', $now, $expires_at);

COMMIT;
```

**Why this is safe with 200 parallel requests**
- **Expired holds stop counting in step 1.** It subtracts them from `reserved` before step 2 checks, in the same transaction, so step 2 only sees units that are really taken.
- **Two requests can never take the same free units.** Step 0 lets one request at a time through for an offer. Even without the lock, step 2 is re-checked against the latest committed row, and the CHECK constraint refuses any oversell.
- **Two requests can never release the same hold twice.** They cannot run step 1 together, and step 1 only touches reservations that are still `active`.
- **Example, 20 units, 200 requests:** they queue at step 0 and go through one by one. The first 20 pass step 2. The other 180 find `reserved + sold + 1 > stock_total`, get no row back and answer `sold_out`. Exactly 20 reservations exist.
- **One fixed lock order everywhere: the offer first, then its reservations.** Every operation that changes stock does this, including webhooks (they read the reservation without a lock to learn its offer, lock the offer, then lock the reservation). A fixed order means no deadlocks.

Trade-off we accept: the lock is held for 3–4 short statements instead of one, and requests for the same offer run one at a time (they would queue on the offer row anyway). Waiting requests hold a pooled connection, so the pool (about 20) is the limit and the rest wait in the app; the request holding the lock already has its connection, so the pool cannot deadlock. If step 2 finds no room, we still commit step 1: releasing overdue holds is always correct.

**Time rule (important).** SQL must never use the database's own clock (`now()`, `current_timestamp`). Every time check gets "now" from our `Clock` as a query parameter: "is the drop open?", "has the reservation expired?" and "did the webhook arrive in time?". Every timestamp we write (created_at, expires_at, resolved_at) comes from the same `Clock`. Without this, the tests could not control time.

Expiry (no timer, no background job; details in `DECISIONS.md`):
- A reservation past `expires_at` stops holding units the moment its time passes, for every read and write.
- **Writes** (reserve, webhook) release overdue holds of that offer first, inside the lock (step 1 above).
- **Reads** calculate available units with the current time: `stock_total − sold − reserved + (quantity of this offer's active reservations with expires_at <= now)`. One query for the whole list, so the list is right at the exact second a hold ends, even if nobody has reserved since.
- My purchases shows an `active` reservation past its time as "Expired".

## 3. Structure

```
shared/     types and Zod schemas used by server and web
server/     API (Fastify)
payments/   mock payment provider (tiny separate service)
web/        React app
docs/
docker-compose.yml
```

### shared/
Zod schemas and the types inferred from them (offer, reservation, purchase, API request and response shapes), plus constants: statuses, categories, max quantity (3). Server and web both import from here, so a type is written once. Money is always `priceCents` (integer). Times are ISO 8601 UTC strings.

### server/
```
routes/     read the request, call a service, return the reply. No business logic.
services/   business rules
db/         all SQL: pool, migrations, seed, one repository file per table group
config.ts   settings from environment (hold minutes, URLs)
clock.ts    the one place that tells the time
```
- **Routes:** auth, offers, reservations, purchases, webhooks. Input is checked with the shared Zod schemas.
- **Services:** auth, offers, inventory, checkout, webhook, purchases.
- **Database code stays in `db/`.** Nothing outside `db/` writes SQL.
- **All stock logic lives in one place:** `inventory.service` (the rules) and `db/inventory.repo` (its SQL). They are the only code that changes `offers.reserved`, `offers.sold` or a reservation's status. Their operations: reserve, expire overdue, confirm sale, release after failed payment, take units for a late payment. Reserve and late-payment take share the same conditional-take code (section 5). Every operation locks the offer row first (section 2). Other services (checkout, webhook) call these and never touch the counters themselves.
- **Time:** services get a `Clock` and pass "now" into SQL as a parameter, for the open check, expiry and every written timestamp. SQL never calls the database's `now()` (see the time rule in section 2). This is what lets the tests control time (Q13).

### web/
```
pages/       OffersPage, ReservationPage, PurchasesPage, LoginPage
components/  OfferCard, OfferFilters, Countdown, ReservationPanel, PurchasesTable, StatusBadge
hooks/       useCountdown, useOffers, useReserve, usePurchases, useAuth
api/         one small fetch client; the only place that calls the server
```
- **One countdown hook:** `useCountdown(targetIso, serverNowIso)` returns the remaining time and an `isDone` flag. It uses the server's time to correct any clock difference on the player's device, and it calls `onDone` so the page can refetch. `OfferCard` uses it for "opens in", `ReservationPanel` uses it for "reservation ends in". The `Countdown` component only displays what the hook returns.
- Pages stay thin: they combine hooks and components.

## 4. Data model

PostgreSQL. All ids are UUIDs. All times are `timestamptz` (stored and sent as UTC). All money is integer cents. Timestamps are always written by the application from the `Clock`; no column default and no query uses the database's own `now()`.

**players**: id, username (unique), password_hash, display_name. Two seeded rows.

**sessions**: token (primary key, random), player_id → players, created_at.

**games**: id, name (unique). Two seeded rows.

**offers**: id, game_id → games, name, category, price_cents, opens_at, stock_total, reserved, sold.
- category must be one of `currency_pack`, `skin`, `bundle`.
- price_cents > 0; stock_total >= 0; reserved >= 0; sold >= 0.
- **reserved + sold <= stock_total** (the safety net from section 2).
- Available units = stock_total − reserved − sold.

**reservations**: id, offer_id → offers, player_id → players, quantity, status, created_at, expires_at, resolved_at (nullable).
- quantity between 1 and 3; status from the table in section 5.
- expires_at is stored at creation (now + hold minutes), so changing the setting later does not change existing reservations, and nothing can extend it.

**orders**: id, reservation_id → reservations (**unique**), amount_cents, status, created_at.
- An order exists only after a succeeded webhook. amount_cents = price × quantity (Q12).
- One order per reservation is the second guard against duplicates (Q15).

**webhook_events**: event_id (primary key), reservation_id, result, received_at. Remembers every webhook already handled.

**What My purchases shows:** each reservation of the player, joined to its order if one exists. Shown status = the order's status when there is an order, otherwise the reservation's status. One query, no extra lookups. The "time" column is the reservation's created_at.

## 5. Statuses

**Reservation** (one per hold):

| From | To | When |
|---|---|---|
| active (shown as "Pending") | confirmed | succeeded webhook arrives before expires_at; units move from reserved to sold |
| active | failed | failed webhook arrives; units are released right away (Q4) |
| active | expired | expires_at passed. Every read already treats it as expired; the units are released in the stored counters the next time anything touches that offer |

Final: confirmed, failed, expired. Nothing leaves a final status.

**Order** (created only by a succeeded webhook):

| Status | When |
|---|---|
| confirmed | normal case, or a late payment where the units were still free |
| refund_needed (shown as "Paid, needs refund") | late payment and someone else already took the units (Q1) |

Both are final.

**What a webhook does.** The first final result wins; later webhooks with a different result are ignored.

| Reservation when the webhook arrives | `succeeded` | `failed` |
|---|---|---|
| active, in time | reservation → confirmed, order confirmed | reservation → failed, units released |
| active, but expires_at already passed | handled as expired first (next row) | handled as expired first, then ignored |
| confirmed | ignored | ignored |
| failed | ignored | ignored |
| expired | late payment, two conditions (below). Reservation stays expired. | ignored |
| any, with an event_id already seen | ignored, answered with 200 | ignored, answered with 200 |

"In time" is judged by the time the backend receives the webhook (Q5). **Late payment** (a `succeeded` webhook for an expired reservation). This is the one case agreed in Q1 where a result arrives after the reservation is already final. There are two conditions:
1. **The units are still free:** give them to the player and confirm the order (order `confirmed`).
2. **Someone else already took them:** do not confirm. Mark the order "Paid, needs refund" (order `refund_needed`). The player sees it in My purchases.

The check uses the same conditional-take code as a normal reserve: the same statement and the same rule, `reserved + sold + quantity <= stock_total`. The only difference is which counter it adds to: a normal reserve adds to `reserved`, a late payment adds straight to `sold`, because the money is already paid. It runs inside the same lock-first transaction and releases overdue holds first, so an expired hold cannot block it. If the statement changes no row, condition 2 applies. So the stock rules still hold in both cases. A second late `succeeded` with a new event_id cannot create a second order because of the unique reservation_id on orders.

## 6. API

All paths start with `/api`. JSON in and out. `Auth` means a logged-in player (Q14). Login sends a session token in the `Authorization` header.

| Method and path | Auth | Purpose |
|---|---|---|
| POST `/auth/login` | no | username + password → token and player |
| GET `/me` | yes | the current player |
| GET `/games` | no | games for the filter |
| GET `/offers` | no | list. Query: `search`, `gameId`, `category`, `openFrom`, `openTo`, `liveOnly`. Each offer has available units. Response includes `serverNow`. |
| GET `/offers/:id` | no | one offer |
| POST `/reservations` | yes | body: offerId, quantity (1–3). Returns the reservation with `expiresAt` and `serverNow`. Errors: 400 bad quantity, 409 `not_open`, 409 `sold_out`. |
| GET `/reservations/:id` | yes | status and countdown. Only the owner can read it; otherwise 404. |
| POST `/reservations/:id/checkout` | yes | asks the mock provider for a payment session; returns the pay page URL. Only for an active, unexpired reservation. |
| GET `/purchases` | yes | the player's own purchases only. The player comes from the token, never from a parameter. |
| POST `/webhooks/payments` | no (provider) | body: eventId, reservationId, result (`succeeded` or `failed`). Always answers 200 for a valid, already-seen or ignored event. |
| GET `/health` | no | for docker compose |

Mock provider (`payments/`, its own port):

| Method and path | Purpose |
|---|---|
| POST `/sessions` | called by the backend to create a payment session |
| GET `/pay/:sessionId` | the fake pay page with "Succeed" and "Fail" buttons |
| POST `/pay/:sessionId/succeed` and `/fail` | sends the webhook to the backend, then redirects the browser back to the web app |
| POST `/sessions/:id/resend` | sends the last webhook again, to demo duplicates |

The redirect back to the web app only shows the current status. It never confirms anything (FR-11).

## 7. Answers to open questions

- **Q9, mock provider: a separate tiny service (`payments/`), not part of the backend.** It has its own container, and the webhook travels over real HTTP across the Docker network. This shows the backend trusts only the webhook. Cost: one more small container.
- **Q13, controlled clock: one `Clock` object.** Services read time only from it and pass it into SQL as a parameter; SQL never uses the database's `now()`. Production uses the real clock; the test uses a fake one that it moves forward by hand. No waiting, same result every run. The expiry test moves the clock past `expires_at` and checks that the units count as available again and that another player can reserve them; no expiry job has to run.
- **Q15, duplicate webhook: event id plus one order per reservation.** The provider gives every payment outcome a unique `eventId`. In one transaction the backend records the id in `webhook_events`; if it already exists, nothing else happens. The unique `reservation_id` on `orders` is the second guard if a repeat ever arrives with a new id.

## 8. Performance (only what we need)

- Filtering, search and the "live only" check run in SQL on the server. The web app does not filter lists itself.
- One query for the offer list (available units are computed in the query) and one for My purchases (a join). No N+1.
- Indexes: `offers(opens_at)`, `offers(game_id)`, `offers(category)`, `reservations(player_id, created_at)`, and a partial index on `reservations(offer_id, expires_at)` where status is active (for releasing overdue holds and for the available-units calculation). `orders.reservation_id` and `webhook_events.event_id` are indexed by their unique keys.
- Name search is a plain case-insensitive match with no index. With about 40 offers a full scan is instant. A trigram index is the fix if the list ever grows.
- No pagination, no cache, no queue, no Redis. The database connection pool is sized so 200 parallel requests wait in line instead of failing.

## 9. Running it

- `docker compose up --build` starts the database, server, payments and web. The server applies migrations and seeds the data when the database is empty.
- `docker compose run --rm server npm test` runs the two required tests against a test database in the same PostgreSQL container.
- `docker compose run --rm server npm run reseed` resets the data, with one drop opening a couple of minutes later (Q8).
- Settings via environment: hold minutes (default 5), database URL, provider URL.

## 10. Tests

- **No oversell (FR-15):** the test creates its own players and an offer with 20 units, sends 200 parallel reserve requests, and expects exactly 20 successes. Then it checks stock is not below zero, sold + reserved is not above stock, and the offer's counters equal the sum of its active and confirmed reservations.
- **Expiry and duplicate webhook (FR-16):** with the fake clock, reserve, move the clock past the window, check the units are back and another player can reserve them. Then deliver the same succeeded webhook twice and expect one order and units sold once.
- Extra cases worth adding if time allows: late webhook with units still free (order `confirmed`), late webhook after someone else took the units (order `refund_needed`, stock rules still true), reserve before opening (409), `failed` then `succeeded` for the same reservation (first wins).
