# DropVault Lite — Working rules

A small store for limited in-game offer drops (hiring test task). Stack: React + TypeScript, Node.js + TypeScript, Fastify, PostgreSQL, Zod, Vitest, TanStack Query. Everything runs with `docker compose`. Write everything in English: replies, code, docs.

## How we work
- **Read first.** Before every task, read `docs/requirements.md`, `docs/architecture.md`, `DECISIONS.md` (repo root) and `docs/PLAN.md`.
- **One phase at a time, in order.** Do not wait for my OK between phases; I approved the plan in `docs/PLAN.md`. Stop after Phase 2 and after Phase 4 so I can review. If something is unclear, ask me.
- **Tests only for risky parts**, right after their code, as `docs/PLAN.md` says. All other tests are written in Phase 11.
- **Before you say a phase is done,** run the existing tests and the typecheck.
- **When a phase is done,** tick its boxes in `docs/PLAN.md` and commit it yourself, one commit per phase, with a message that says what we did.
- **Ask me first** before adding a package that `docs/architecture.md` does not name, or changing anything already decided in the docs.
- **Log every exchange** in `AI_LOG.md` (repo root). Only add new entries at the end of the file. Copy my message exactly, word for word. Never change or delete older entries. Add the entry after the work succeeded: my message, then a short summary of what you did.
- Keep replies short and plain.

## Main rules
- **Stock:** every stock operation locks the offer row first, then its reservations. All stock logic lives only in `server/src/services/inventory.service.ts` and `server/src/db/inventory.repo.ts`. Nothing else writes `offers.reserved`, `offers.sold` or `reservations.status`.
- **Time:** only from our `Clock`, passed into SQL as a parameter. SQL never uses `now()` or `current_timestamp`, and no column default uses them.
- **Purchases:** confirmed only by the payment webhook, never by the browser redirect or the frontend.
- **Privacy:** a player sees only their own purchases. The player comes from the session token, never from a request parameter. Enforced on the server.
- **Webhooks:** a duplicate is recognized by its event id, plus one order per reservation. The first final result wins. A late payment is confirmed only if the units are still free; otherwise the order is "Paid, needs refund".
- **Data:** prices in cents, times in UTC.

## Structure
- Types and Zod schemas live only in `shared/`.
- Server: routes only read the request and call a service; business rules in `services/`; all SQL in `db/`.
- Web: reusable components in `components/`, reusable hooks in `hooks/`, one `useCountdown` for every countdown.

## Run and test
- Start everything: `docker compose up --build` (web http://localhost:8080, API :3000, payments :4000).
- Tests need the database: `docker compose up -d db --wait`, then `npm test` and `npm run typecheck`.
- Reset demo data: `docker compose run --rm server npm run reseed`.
- Required tests: `server/test/required/`. Test logins: alice / bob, password `password123`.
- Layout: `shared/` (types, Zod), `server/` (routes → services → db), `payments/` (mock provider), `web/` (React).
