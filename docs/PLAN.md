# DropVault Lite — Build Plan (draft for review)

Based on `requirements.md` (FR-1…FR-16), `architecture.md` and `DECISIONS.md`. No stack or design changes here.

## Rules for every phase
- **Tests only where it is risky, right after the code.** The 200-request test is written right after the stock code (Phase 2). The expiry + duplicate-webhook test is written right after the webhook code (Phase 4). The HTTP version of the 200-request test is written right after the routes (Phase 7). All other tests wait until Phase 11, at the end.
- **One phase = one commit.** When a phase is done, Claude ticks its boxes and stops; you review and commit. A phase is done when its boxes are ticked, the typecheck passes and the existing tests pass.
- **Order:** stock logic and the two required tests first, UI last. The web app is required: the UI can stay plain, but it must work.
- **Modular, as in `architecture.md`:**
  - Shared types and Zod schemas live only in `shared/`. Nothing is typed twice.
  - Stock logic lives only in `server/src/services/inventory.service.ts` and `server/src/db/inventory.repo.ts`. Routes never touch stock.
  - Routes only read the request and call a service. SQL lives only in `server/src/db/`.
  - Web: pages stay thin; reusable components in `components/`, reusable hooks in `hooks/`, one `useCountdown`.
- **Time:** all code reads time from the `Clock`; SQL never uses `now()`.
- **After each turn:** add the exchange at the end of `AI_LOG.md` (repo root). Never change older entries.
- **Before Phase 0:** `CLAUDE.md` is written; it holds these working rules.

## Time estimate

Estimates are for the build only (Claude writes code and tests, you review). The planning documents already written are not counted. The first plan had 16 phases and about 4 h 15 min, over the 4-hour limit, so the small phases were merged. Moving most tests to the end does not change the total: the same work is just done later, in Phase 11.

| # | Phase | Time | FRs |
|---|---|---|---|
| 0 | Scaffold, database container, shared types | 10 min | FR-6 (input) |
| 1 | Database schema, clock, test helpers | 15 min | FR-9 |
| 2 | Inventory: reserve + no-oversell test | 25 min | FR-5, FR-6, FR-7, FR-9, FR-15 |
| 3 | Lazy expiry: units come back | 10 min | FR-8 |
| 4 | Webhooks + expiry and duplicate-webhook test | 25 min | FR-11, FR-12, FR-13, FR-16 |
| 5 | Login, sessions and seed data | 10 min | FR-1, FR-2 |
| 6 | Offers API: list, search, filters | 10 min | FR-3, FR-4, FR-5 |
| 7 | Reservations, purchases and webhook routes | 15 min | FR-6, FR-7, FR-12, FR-14, FR-15 (HTTP) |
| 8 | Mock payment provider, checkout, Docker for the backend | 20 min | FR-10, FR-11 |
| 9 | Web: scaffold, login, countdown hook, offers page | 20 min | FR-1, FR-3, FR-4, FR-5 (UI) |
| 10 | Web: reservation, checkout, My purchases, web container | 20 min | FR-6, FR-7, FR-8, FR-10, FR-11, FR-14 (UI) |
| 11 | Remaining tests | 40 min | FR-1…FR-14 |
| 12 | Finish: README, CLAUDE.md, full check | 15 min | deliverables |
| | **Total** | **235 min (3 h 55 min)** | |

That is under 4 hours but with only 5 minutes of room. If a phase runs long, the UI stays plain (no styling work) but still works. Only the optional items are ever cut.

---

## Phase 0 — Scaffold, database container, shared types (10 min)
**Goal:** an empty but runnable monorepo with a PostgreSQL container, a test runner, and the shared types and schemas used by server and web.
**FRs:** FR-6 (quantity rule). NFR: start from an empty repo.

**Files:** `package.json` (npm workspaces: `shared`, `server`, `payments`, `web`), `tsconfig.base.json`, `.gitignore`, `.env.example`, `docker-compose.yml` (db only for now), `docker/init-test-db.sql`, `server/package.json`, `server/tsconfig.json`, `server/vitest.config.ts`, `server/test/smoke.test.ts`, `shared/package.json`, `shared/tsconfig.json`, `shared/src/index.ts`, `shared/src/constants.ts`, `shared/src/schemas/{offer,reservation,purchase,webhook,auth,errors}.ts`, `shared/test/schemas.test.ts`.

**Tests (written in Phase 11)**
- `server/test/smoke.test.ts`: connects to the test database and runs `select 1`.
- `shared/test/schemas.test.ts`:
  - Quantity accepts 1, 2, 3; rejects 0, 4, 1.5, "2" and missing.
  - Webhook body accepts `succeeded` / `failed` with an `eventId` and `reservationId`; rejects anything else.
  - Offer list query accepts valid filters and rejects an unknown category.

**Tasks**
- 0.1 Workspaces and TypeScript
  - Root `package.json` with workspaces; shared strict `tsconfig.base.json`.
  - `server/` package with Fastify, `pg`, Zod, Vitest, `tsx`.
- 0.2 Database container
  - `docker-compose.yml` with PostgreSQL and a health check.
  - Init script creates a second database for tests.
- 0.3 Test runner: Vitest config that runs test files one after another (no file parallelism).
- 0.4 Shared constants: categories, reservation statuses, order statuses, max quantity (3), default hold minutes (5).
- 0.5 Shared schemas and inferred types
  - Offer (with `priceCents`, `opensAt`, `available`, `serverNow`), reservation (with `expiresAt`), purchase row (offer name, quantity, time, status), webhook body, login body.
  - Error shape with codes: `not_open`, `sold_out`, `invalid_quantity`, `unauthorized`, `not_found`.
- 0.6 Export everything from `shared/src/index.ts`; server and web import `@dropvault/shared`.

**Done when**
- [x] `docker compose up db` starts a healthy database.
- [x] Typecheck passes.
- [x] No type for an offer, reservation or purchase is defined outside `shared/`.
- [x] `.env.example` lists every setting used so far.

Suggested commit message: "Scaffold monorepo, database container and shared types".

---

## Phase 1 — Database schema, clock, test helpers (15 min)
**Goal:** the data model from `architecture.md` section 4, with every constraint, plus the pieces that make tests controllable.
**FRs:** FR-9 (database safety net).

**Files:** `server/src/config.ts`, `server/src/clock.ts`, `server/src/db/pool.ts`, `server/src/db/tx.ts`, `server/src/db/migrate.ts`, `server/src/db/migrations/001_init.sql`, `server/test/helpers/{db.ts,factories.ts,fakeClock.ts,invariants.ts}`, `server/test/db-constraints.test.ts`.

**Tests (written in Phase 11):** `db-constraints.test.ts`, written against raw SQL.
- Inserting an offer with `reserved + sold > stock_total` fails; so do negative counters and a price of 0.
- Quantity 0 and 4 fail on `reservations`; an unknown status or category fails.
- A second order for the same reservation fails (unique).
- The same `event_id` twice fails (primary key).

**Tasks**
- 1.1 Config: database URL, hold minutes (default 5), payments URL.
- 1.2 Clock: `Clock` interface with `now()`; `SystemClock`; `FakeClock` (test) with `advance()` and `set()`.
- 1.3 Migration `001_init.sql`
  - Tables: players, sessions, games, offers, reservations, orders, webhook_events.
  - All times `timestamptz`; prices in cents; CHECK constraints from the architecture.
  - Indexes: `offers(opens_at)`, `offers(game_id)`, `offers(category)`, `reservations(player_id, created_at)`, partial `reservations(offer_id, expires_at)` where active.
  - No column default uses `now()`.
- 1.4 Pool and transaction helper (`withTx`), migration runner.
- 1.5 Test helpers
  - Factories: create a player, a game, an offer (stock, opens_at), each with unique names so tests do not collide.
  - `assertInvariants(offerId)`: stock not below zero, `reserved + sold <= stock_total`, counters equal the sum of the right reservations and orders.

**Done when**
- [x] Typecheck passes.
- [x] `grep` finds no `now()` in migrations or queries.
- [x] Migrations apply to an empty database in one command.

Suggested commit message: "Add database schema, clock and test helpers".

---

## Phase 2 — Inventory: reserve and the no-oversell test (25 min)
**Goal:** the core. Reserving follows the lock-first steps from `architecture.md` section 2.
**FRs:** FR-5 (server side), FR-6, FR-7, FR-9, FR-15.

**Files:** `server/src/db/inventory.repo.ts`, `server/src/services/inventory.service.ts`, `server/test/required/no-oversell.test.ts`, `server/test/reserve.test.ts`.

**Test, written right after the stock code (risky part)**
- **Required (FR-15):** `no-oversell.test.ts`. The test creates 200 players and an offer with 20 units opened by the clock. It sends 200 parallel `reserve` calls. Expect exactly 20 successes and 180 `sold_out`. Then run `assertInvariants`: stock not below zero, `reserved + sold <= stock_total`.

**Tests (written in Phase 11)**
- `reserve.test.ts`:
  - Before `opens_at`: rejected with `not_open`; stock unchanged.
  - All-or-nothing: 2 units left, request 3 → rejected, stock still 2.
  - Quantities 1, 2, 3 work; 0 and 4 are rejected.
  - Sold out and not-open give different errors.
  - `expires_at` = now + hold minutes; a different hold setting changes it.

**Tasks**
- 2.1 `inventory.repo.ts` (all SQL for stock)
  - `lockOffer`, `releaseOverdue`, `takeUnits(counter)`, `insertReservation`.
  - Every query takes `$now`; none uses `now()`.
- 2.2 `inventory.service.ts`: `reserve(playerId, offerId, quantity)`
  - One transaction: lock → release overdue → conditional take → insert reservation.
  - Typed errors: `NotOpen`, `SoldOut`, `InvalidQuantity`. If the take fails, still commit the release.
- 2.3 Write the no-oversell test right after the code and make it pass. Then you run the no-oversell test by hand to check it is stable (see below).

**Done when**
- [x] The no-oversell test passes.
- [x] **Manual stability check, done by you once:** run the no-oversell test about 20 times in a row from the terminal. This is not part of the test suite and is not automated.
- [x] No code outside `inventory.repo.ts` writes `offers.reserved` or `offers.sold`.
- [x] Invariant helper reports clean after every test.

Suggested commit message: "Add inventory reserve and no-oversell test".

---

## Phase 3 — Lazy expiry: units come back (10 min)
**Goal:** a hold past its time stops counting, with no timer and no background job.
**FRs:** FR-8, FR-16 (expiry part).

**Files:** `server/src/db/offers.repo.ts` (availability calculation), `server/test/required/expiry-and-duplicate-webhook.test.ts` (the expiry case is added in Phase 4).

**Tests** (with `FakeClock`, no real waiting)
- **Required (FR-16, expiry part), written in Phase 4 together with the webhook test:** player A reserves all units; player B is refused. Advance the clock past `expires_at`. Without any reserve call, the offer's available units are back to full. Player B can now reserve them.
- *(Phase 11)* Boundary: exactly at `expires_at` the hold counts as expired.
- *(Phase 11)* After release, `reserved` in the table matches reality and `assertInvariants` is clean.
- *(Phase 11)* No way to extend: nothing in the service changes `expires_at`.

**Tasks**
- 3.1 One reusable availability calculation: `stock_total − sold − reserved + (active reservations of the offer past their time)`, with `$now` as parameter.
- 3.2 `offers.repo.findById(id, now)` returns the offer with `available`.
- 3.3 Confirm step 1 of reserve (release overdue) handles several overdue holds at once.

**Done when**
- [x] Typecheck passes.
- [x] Availability is correct with no reserve call and no timer (proved by the required test in Phase 4).

Suggested commit message: "Add lazy expiry and availability calculation".

---

## Phase 4 — Webhooks and the expiry + duplicate-webhook test (25 min)
**Goal:** the webhook rules from `architecture.md` section 5 and `DECISIONS.md` decision 3.
**FRs:** FR-11 (backend side), FR-12, FR-13, FR-16.

**Files:** `server/src/services/webhook.service.ts`, `server/src/db/orders.repo.ts`, `server/src/db/webhookEvents.repo.ts`, more operations in `inventory.repo.ts` and `inventory.service.ts` (confirm sale, release on failed payment, take for late payment), `server/test/required/expiry-and-duplicate-webhook.test.ts` (webhook cases), `server/test/webhook-rules.test.ts`, `server/test/guard-inventory-only.test.ts`.

**Test, written right after the webhook code (risky part)**
- **Required (FR-16):** `expiry-and-duplicate-webhook.test.ts`, with `FakeClock` and no real waiting. Same result on every run.
  - Expiry: player A reserves all units; player B is refused. Advance the clock past `expires_at`. Without any reserve call, available units are back to full and player B can reserve them.
  - Duplicate webhook: the same `succeeded` webhook delivered twice gives exactly one order and the units are sold once.


**Tests (written in Phase 11)**
- `webhook-rules.test.ts`:
  - In-time `succeeded`: reservation confirmed, units move from reserved to sold, order `confirmed`.
  - `failed`: units released at once, reservation failed.
  - First final result wins: `succeeded` then `failed` (ignored); `failed` then `succeeded` (ignored).
  - A repeat with a new `eventId` still creates no second order (unique reservation).
  - Active but past `expires_at`: handled as expired first.
  - Late payment, units free: order `confirmed`.
  - Late payment, units taken by someone else: order `refund_needed`, stock rules still true.
  - Late payment race: two late payments for the last unit → one `confirmed`, one `refund_needed`.
- `guard-inventory-only.test.ts`: scans the source and fails if SQL that writes `offers.reserved`, `offers.sold` or `reservations.status` appears outside `inventory.repo.ts`.

**Tasks**
- 4.1 Inventory operations (same files as reserve): `confirmSale`, `releaseReservation`, `takeForLatePayment` (the same conditional take as reserve, adding to `sold`).
- 4.2 Event log and orders repos: record `eventId` (ignore if present); insert order (unique `reservation_id`).
- 4.3 `webhook.service.handle(body, now)`, in one transaction
  - Record the event id; if already seen, stop and answer OK.
  - Read the reservation (no lock) to find the offer; lock the offer; lock the reservation; release overdue holds.
  - Apply the status table: confirm, fail, late payment, or ignore.
- 4.4 Write the required test right after the code and make it pass. (The guard test is written in Phase 11.)

**Done when**
- [ ] The required test passes (expiry and duplicate webhook), the no-oversell test still passes, and `assertInvariants` is clean.

Suggested commit message: "Add webhook handling, late payment and duplicate protection".

---

## Phase 5 — Login, sessions and seed data (10 min)
**Goal:** the two seeded players can log in; the database can be filled with about 40 offers.
**FRs:** FR-1, FR-2.

**Files:** `server/src/app.ts` (app factory), `server/src/routes/auth.routes.ts`, `server/src/services/auth.service.ts`, `server/src/plugins/auth.ts`, `server/src/db/players.repo.ts`, `server/src/db/seed.ts`, `server/test/auth.test.ts`, `server/test/seed.test.ts`.

**Tests (written in Phase 11)**
- `auth.test.ts`: right password gives a token; wrong password and unknown user are rejected; `GET /api/me` works with the token and fails without; there is no sign-up route.
- `seed.test.ts`: about 40 offers, 2 games, all 3 categories, 2 players, at least one offer opening in the future; running the seed twice does not duplicate.

**Tasks**
- 5.1 App factory (`buildApp` with the clock and pool passed in, so tests can inject a fake clock).
- 5.2 Auth: password hashing with Node's built-in `crypto`; random session token stored in `sessions`; `requireAuth` hook (used by routes in Phase 7).
- 5.3 Seed
  - 2 games, 2 players, about 40 offers, mixed stock, some already open and some upcoming.
  - Opening times relative to seeding time, with one drop opening a couple of minutes later (Q8).
  - `npm run reseed` resets and re-seeds.

**Done when**
- [ ] Login works by hand and the seed gives about 40 offers.
- [ ] The test logins are written down for the README.

Suggested commit message: "Add login, sessions and seed data".

---

## Phase 6 — Offers API: list, search, filters (10 min)
**Goal:** the offer list with all filters, done in SQL.
**FRs:** FR-3, FR-4, FR-5 (countdown data).

**Files:** `server/src/routes/offers.routes.ts`, `server/src/services/offers.service.ts`, list query in `server/src/db/offers.repo.ts`, `server/test/offers-api.test.ts`.

**Tests (written in Phase 11)** (with `FakeClock`)
- Search by name (case-insensitive); filter by game, by category, by opening date range; "live only".
- Filters work alone and combined; no match returns an empty list, not an error.
- Live = opening time has passed; a sold-out live drop is still listed with 0 available (Q6).
- Available units include units from overdue holds (decision 2).
- The response has `opensAt`, `available` and `serverNow`.
- `GET /api/games`; `GET /api/offers/:id` returns 404 for an unknown id.

**Tasks**
- 6.1 Query parameters validated with the shared schema.
- 6.2 One list query with parameterized filters and the availability calculation. No N+1.
- 6.3 Routes: `GET /api/offers`, `GET /api/offers/:id`, `GET /api/games`.

**Done when**
- [ ] Every filter works by hand against the API.
- [ ] The list is one query (checked by reading the repo).

Suggested commit message: "Add offers API with search and filters".

---

## Phase 7 — Reservations, purchases and webhook routes (15 min)
**Goal:** all player and provider calls over HTTP, with the right errors and privacy.
**FRs:** FR-6, FR-7, FR-12, FR-14, FR-15 (HTTP version).

**Files:** `server/src/routes/{reservations,purchases,webhooks}.routes.ts`, `server/src/services/purchases.service.ts`, `server/src/db/purchases.repo.ts` (read only), `server/src/plugins/errors.ts`, `server/test/reservations-api.test.ts`, `server/test/purchases-api.test.ts`, extra case in `server/test/required/no-oversell.test.ts`.

**Tests (written in Phase 11)**
- `reservations-api.test.ts`: reserve without login → 401; quantity 0 or 4 → 400; before opening → 409 `not_open`; sold out → 409 `sold_out`; `GET /api/reservations/:id` works for the owner and gives 404 for another player; the response has `expiresAt` and `serverNow`.
- `purchases-api.test.ts`:
  - A player sees only their own rows; no parameter can select another player; another player's reservation id gives 404.
  - Status shown: Pending, Confirmed, Failed, Expired (an active hold past its time shows as Expired), "Paid, needs refund".
  - Each row has offer name, quantity, time, status.
- Webhook route: valid body → 200; the same body twice → 200 and one order; invalid body → 400.

**Test, written right after the routes (risky part)**
- **Required, HTTP version of the 200-request test:** 200 parallel `POST /api/reservations` from 200 different logged-in players on a 20-unit offer: exactly 20 `201` and 180 `409`; invariants clean.

**Tasks**
- 7.1 Error plugin: maps typed service errors to HTTP codes and the shared error shape.
- 7.2 Reservation routes: create, get one (owner only).
- 7.3 Purchases: one join query (reservation + optional order); status from the order if there is one, otherwise from the reservation and the clock.
- 7.4 Webhook route: validate, call `webhook.service`, no login (Q14).

**Done when**
- [ ] The HTTP 200-request test passes.
- [ ] Every route is thin: validate, call a service, reply.

Suggested commit message: "Add reservation, purchases and webhook routes".

---

## Phase 8 — Mock payment provider, checkout, Docker for the backend (20 min)
**Goal:** the fake provider and the checkout link, so a purchase is confirmed only by the webhook; and `docker compose up --build` gives a working backend.
**FRs:** FR-10, FR-11. NFR: easy to run.

**Files:** `payments/package.json`, `payments/tsconfig.json`, `payments/src/{server.ts,sessions.ts,payPage.ts,webhookClient.ts}`, `server/src/services/checkout.service.ts`, `server/src/routes/checkout.routes.ts`, `server/src/main.ts`, `server/Dockerfile`, `payments/Dockerfile`, `docker-compose.yml`, `.env.example`, `payments/test/payments.test.ts`, `server/test/checkout.test.ts`, `server/test/flow.test.ts`.

**Tests (written in Phase 11)**
- `payments.test.ts`: create a session; the pay page shows both buttons; "succeed" sends a webhook with an `eventId` and result `succeeded`, then redirects back; "fail" sends `failed`; "resend" sends the same `eventId` again.
- `checkout.test.ts`: only the owner can check out; an expired or non-active reservation is refused; a valid one returns the pay page URL.
- `flow.test.ts` (server and payments running on test ports, real HTTP): reserve → checkout → press succeed → the webhook arrives → purchase `Confirmed`. Opening only the return URL (the browser redirect) changes nothing. Fail → units released.
- Docker (checked now, by running; not a test file): clean `docker compose up --build`, then `GET /api/health` and `GET /api/offers` answer; `docker compose run --rm server npm test` passes.

**Tasks**
- 8.1 Payments service: `POST /sessions`, `GET /pay/:id`, `POST /pay/:id/succeed|fail`, `POST /sessions/:id/resend`; plain HTML page; sessions kept in memory.
- 8.2 Webhook client in payments: unique `eventId` per outcome, posts to the server's webhook URL.
- 8.3 Checkout service: create a provider session for an active, unexpired reservation; return `payUrl`.
- 8.4 Dockerfiles (build once, run compiled code; workspaces copied so `shared` is available).
- 8.5 Compose: db → server → payments with health checks and the right internal URLs.
- 8.6 Server start: apply migrations; seed when the database is empty. `docker compose run --rm server npm run reseed` works.

**Done when**
- [ ] By hand: pressing succeed confirms the purchase through the webhook; the browser redirect alone does not.
- [ ] Duplicate demo works through "resend".
- [ ] A clean start works with one command, and the existing tests pass inside Docker.
- [ ] The backend is complete: from here only the web app is missing.

Suggested commit message: "Add mock payment provider, checkout and docker compose for the backend".

---

## Phase 9 — Web: scaffold, login, countdown hook, offers page (20 min)
**Goal:** the web app starts, logs a player in, and shows the offers with filters. One countdown hook, used for "opens in" now and "reservation ends in" later.
**FRs:** FR-1, FR-3, FR-4, FR-5 (UI).

**Files:** `web/package.json`, `web/vite.config.ts`, `web/index.html`, `web/src/{main.tsx,App.tsx}`, `web/src/api/client.ts`, `web/src/hooks/{useAuth,useCountdown,useOffers}.ts`, `web/src/pages/{LoginPage,OffersPage}.tsx`, `web/src/components/{Layout,RequireAuth,Countdown,OfferCard,OfferFilters}.tsx`, `web/test/{client,useAuth,LoginPage,useCountdown,OfferCard,OfferFilters}.test.tsx`.

**Tests (written in Phase 11)**
- `client`: sends the token in the header; turns an error reply into a typed error from `shared`.
- `useAuth`: login stores the token, logout clears it. `LoginPage` shows an error for wrong credentials.
- `useCountdown(targetIso, serverNowIso)` with fake timers:
  - Counts down every second.
  - Corrects for a device clock that is wrong, using `serverNow`.
  - Calls `onDone` once at zero and does not go below zero.
  - Works the same for two different targets (an opening time and a reservation end).
- `OfferCard`: an upcoming offer shows "opens in" and no reserve button; a live offer shows availability; a sold-out one is labeled.
- `OfferFilters`: changing a filter changes the query sent to the API; an empty result shows a message.

**Tasks**
- 9.1 Bare Vite + React + TypeScript; Vitest with Testing Library; TanStack Query; React Router.
- 9.2 `api/client.ts`: the only place that calls the server; types come from `shared`.
- 9.3 `useAuth`, `LoginPage`, `RequireAuth`, `Layout` with navigation.
- 9.4 `useCountdown` and the display-only `Countdown` component.
- 9.5 `useOffers(filters)`; filters are sent to the server (no client-side filtering).
- 9.6 `OfferCard`, `OfferFilters` (search, game, category, native date inputs, live-only), `OffersPage`.
- 9.7 When a countdown ends, the page refetches.

**Done when**
- [ ] Web typecheck passes.
- [ ] Login and the offers page work against the running backend, including an upcoming drop that opens during the demo.

Suggested commit message: "Add web scaffold, login, countdown hook and offers page".

---

## Phase 10 — Web: reservation, checkout, My purchases, web container (20 min)
**Goal:** a player reserves, sees the countdown, goes to the pay page, comes back to the real status, and sees their purchases. The whole system runs in docker compose.
**FRs:** FR-6, FR-7, FR-8, FR-10, FR-11, FR-14 (UI).

**Files:** `web/src/hooks/{useReserve,useReservation,usePurchases}.ts`, `web/src/components/{ReservationPanel,PurchasesTable,StatusBadge}.tsx`, `web/src/pages/{ReservationPage,PurchasesPage}.tsx`, `web/Dockerfile`, `web/nginx.conf`, `docker-compose.yml`, `web/test/{ReservationPanel,ReservationPage,PurchasesTable,StatusBadge}.test.tsx`.

**Tests (written in Phase 11)**
- `ReservationPanel`: quantity picker allows only 1–3; shows "reservation ends in" using the same `useCountdown`; when it ends, shows "expired" and disables paying.
- `ReservationPage`: shows `sold_out` and `not_open` errors clearly; after the pay page, shows "Pending" until the server reports another status. The page never marks a purchase confirmed by itself.
- `StatusBadge`: one label per status, including "Paid, needs refund".
- `PurchasesTable`: shows offer, quantity, time, status; shows an empty message.

**Tasks**
- 10.1 `useReserve` (mutation) and `useReservation` (status, polled while pending).
- 10.2 `ReservationPanel`: quantity, reserve, countdown, "Pay" button that calls checkout and goes to `payUrl`.
- 10.3 Return handling: after the provider redirects back, show the current server status (Pending, Confirmed, Failed, Expired).
- 10.4 `usePurchases`, `PurchasesTable`, `StatusBadge` (reused on the reservation page), `PurchasesPage`.
- 10.5 Web Dockerfile: build with Vite, serve with nginx, pass `/api` to the server. Add `web` to compose.

**Done when**
- [ ] Web typecheck passes.
- [ ] Full flow works by hand: reserve, pay (succeed), see Confirmed; reserve, wait for expiry, see Expired.
- [ ] `docker compose up --build` serves the whole system; both test players see only their own purchases.

Suggested commit message: "Add reservation flow, My purchases and web container".

---

## Phase 11 — Remaining tests (40 min)
**Goal:** write all the tests that were not risky enough to write first.
**FRs:** FR-1…FR-14 (the required tests already exist).

**Files:** every test file listed under "Tests (written in Phase 11)" in Phases 0–10.

**Tasks**
- 11.1 Shared and database: `schemas.test.ts`, `smoke.test.ts`, `db-constraints.test.ts`.
- 11.2 Stock and webhooks: `reserve.test.ts`, the expiry extras from Phase 3, `webhook-rules.test.ts`, `guard-inventory-only.test.ts`.
- 11.3 Server API: `auth.test.ts`, `seed.test.ts`, `offers-api.test.ts`, `reservations-api.test.ts`, `purchases-api.test.ts`, the webhook route test, `payments.test.ts`, `checkout.test.ts`, `flow.test.ts`.
- 11.4 Web: `client`, `useAuth`, `LoginPage`, `useCountdown`, `OfferCard`, `OfferFilters`, `ReservationPanel`, `ReservationPage`, `StatusBadge`, `PurchasesTable`.
- 11.5 If a test finds a bug, fix it. Ask before changing anything already decided in the docs.

**Done when**
- [ ] All tests pass and the typecheck passes.
- [ ] Every FR has a passing test or a documented manual check.

Suggested commit message: "Add remaining tests".

---

## Phase 12 — Finish: README, CLAUDE.md, full check (15 min)
**Goal:** everything the brief lists as deliverables, and one full check from a clean start.
**FRs:** deliverables (section 5 of the brief).

**Files:** `README.md`, `CLAUDE.md`, `DECISIONS.md` (check against the code), `AI_LOG.md`.

**Tasks**
- 12.1 `README.md`: what it is, how to run it in 3 commands or fewer, test logins, how to run the tests, how to reseed, what we cut.
- 12.2 `CLAUDE.md`: final version (stack, structure, the rules above, how to run tests).
- 12.3 Check `DECISIONS.md` against the code: every statement is true. The "AI workflow" section is written by you.
- 12.4 Full check from a clean clone
  - `docker compose down -v`, then `docker compose up --build`.
  - Run all tests once, including both required tests.
  - Walk through the demo: browse, a drop opening live, reserve, pay, duplicate "resend", expiry, My purchases for both players.
- 12.5 Check the FR table below: every FR has a passing test or a documented manual check.
- 12.6 Git history is real: one commit per phase, no squashing. `AI_LOG.md` is complete.

**Done when**
- [ ] A clean clone runs from the README in 3 commands or fewer.
- [ ] The "what we cut" list in the README is honest.

Suggested commit message: "Add README, CLAUDE.md and final checks".

---

## FR to phase

| FR | Phases |
|---|---|
| FR-1 | 5, 9 |
| FR-2 | 5 |
| FR-3, FR-4 | 6, 9 |
| FR-5 | 2, 6, 9 |
| FR-6, FR-7 | 2, 7, 10 |
| FR-8 | 3, 10 |
| FR-9 | 1, 2, 4 |
| FR-10 | 8, 10 |
| FR-11 | 4, 8, 10 |
| FR-12 | 4, 7 |
| FR-13 | 4 |
| FR-14 | 7, 10 |
| FR-15 | 2, 7 |
| FR-16 | 3, 4 |

Tests for FR-1 … FR-14 that are not marked "Required" are written in Phase 11.

## If time runs out
- **The web app is required and is never cut.** If we are short on time, the UI stays plain (no styling work), but every flow must work.
- Phases 0–8 (the backend) and both required tests are never cut.
- **Only the optional items below are cut.** Whatever we cut goes into the README under "what we cut".

## Optional, only after Phase 12 and only if time is left
- Webhook shared-secret check (Q10).
- Live stock for other players (polling).
- Per-player purchase limit.
- QR code on the purchase receipt.
- Minimal admin page.
- A few lines on what to cache and what never to cache during a live drop.
