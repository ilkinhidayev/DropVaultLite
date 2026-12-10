# DropVault Lite — Requirements

Source: `brief.md` only. Nothing here comes from outside the brief, except the open questions, which are marked as our proposals. No stack or design choices are made in this document.

## 1. Functional requirements

### Players and login
**FR-1 Seeded players and login**
- There are exactly 2 seeded players. No registration.
- AC: a seeded player can log in; wrong credentials are rejected; there is no sign-up path.
- Which actions require login is an agreed assumption, not in the brief (see Q14).

### Offers
**FR-2 Seed data**
- About 40 offers across 2 games. Each has a name, game, category (currency pack, skin, or bundle), price, opening time and stock.
- At least one drop opens during the demo.
- AC: after seeding, there are about 40 offers, 2 games and all 3 categories present; at least one offer has an opening time still in the future.

**FR-3 Offer list**
- AC: the list shows each offer's name, game, category, price, opening time and availability.

**FR-4 Search and filters**
- Search by name. Filter by game, category and opening date range. A "live drops only" filter.
- AC: each filter works alone and combined with the others; a search or filter with no match shows an empty result, not an error.

**FR-5 Upcoming drops**
- AC: an offer that has not opened shows a countdown to its opening time.
- AC: a reserve request for an unopened offer is rejected by the server, not only blocked in the UI.

### Reservation
**FR-6 Reserve units**
- A player reserves 1–3 units of an offer. Stock is pooled: all units of an offer are identical.
- AC: quantities 1, 2 and 3 are accepted; 0, 4 and non-numbers are rejected.
- AC: a multi-unit reservation is all-or-nothing. With 2 units left, a request for 3 gets nothing and the stock stays at 2.

**FR-7 Hold window and countdown**
- A reservation holds the units for X minutes. X is configurable; default 5.
- AC: with no configuration the window is 5 minutes; changing the setting changes the window.
- AC: the player sees a countdown for their reservation.

**FR-8 Expiry**
- A reservation cannot be extended or renewed. If the purchase is not confirmed in time, the reservation expires and its units return to stock for everyone.
- AC: once the window ends, the units go back to stock for everyone: any other player can reserve them after expiry.
- How expiry fires is not decided here; we decide it when we design the architecture.
- AC: there is no way to extend or renew an expired or active reservation.

**FR-9 Inventory invariants (the core of the task)**
- Stock never goes below zero. Sold + reserved never exceeds stock.
- AC: under parallel requests the invariants hold at every moment (see FR-15).

### Checkout and webhook
**FR-10 Mock payment provider**
- A fake pay page with succeed and fail outcomes. After the player chooses, the provider calls the backend with a webhook.
- AC: both outcomes can be triggered from the pay page, and each one results in a webhook call to the backend.

**FR-11 Purchase confirmed only by the webhook**
- AC: the browser redirect back from the pay page never confirms a purchase. Without a webhook, the order stays unconfirmed.

**FR-12 Duplicate webhooks**
- The same webhook may arrive more than once.
- AC: delivering the same succeeded webhook twice creates exactly one order and sells the units once.
- How a duplicate is recognized is not in the brief (see Q15).

**FR-13 Late webhook**
- A succeeded webhook can arrive after the reservation expired and the units were resold. The behavior must be decided and written in `DECISIONS.md`.
- AC: whatever is decided, stock never goes below zero and sold + reserved never exceeds stock. This still holds if the late webhook takes units again (see Q1).

### Purchases
**FR-14 My purchases**
- Shows offer, quantity, time and status.
- AC: a player sees only their own purchases. The server enforces this: requesting another player's data returns nothing or an error, even when the request is crafted by hand.

### Required tests
**FR-15 No-oversell test**
- AC: 200 parallel reserve attempts from different players on an offer with 20 units give exactly 20 successful reservations. The test creates its own players.
- AC: after the 200 requests, the test also checks that stock is not below zero and that sold + reserved is not more than stock.

**FR-16 Expiry and duplicate-webhook test**
- AC: with a controlled clock and no real waiting, an unpaid reservation expires and its units return. A webhook delivered twice gives one order. Same result on every run.

## 2. Non-functional requirements

- **Correctness over polish.** A plain UI is fine; correct inventory is required. A polished UI that oversells fails.
- **Determinism.** Tests give the same result every run, with no real waiting.
- **Server-side enforcement.** Opening time, quantity limits, reservation rules and purchase privacy are enforced on the server.
- **Stack (given by the brief).** React + TypeScript for the frontend, Node.js + TypeScript for the backend. Everything else is open and needs your approval first.
- **Start from an empty repo.** No starter kits or admin templates. UI libraries and a bare scaffold (for example Vite) are fine.
- **Easy to run.** Start the whole system, with seed data, in 3 commands or fewer, from the README.
- **Effort and deadline.** 2–4 hours of work; submit within 2 days of receiving the task.
- **If time runs out,** cut from the bottom up (optional items first) and say what was cut.
- **AI use is mandatory.** Claude Code is the main tool. We must be able to explain every line.
- **Real commit history.** No squashing.

### Deliverables (one public GitHub repo)
- Working frontend, backend, mock payment provider, seed data and the two tests.
- `README.md`: what it is, how to run it in 3 commands or fewer, test logins, what we cut.
- `DECISIONS.md`: the three decisions (inventory and concurrency, reservation expiry, webhooks), each with options considered, choice and accepted trade-off; plus an AI workflow section (how Claude was set up, and one example where Claude was wrong and how we caught it).
- `AI_LOG.md`: the main prompts, word for word and in order.
- `CLAUDE.md`.

## 3. Optional, only once the core is solid
Not required. Listed in the brief as "if time is left":
- QR code on each purchase receipt.
- Live stock for other players (polling, SSE or WebSocket).
- Per-player purchase limit.
- Webhook signature check.
- A minimal admin page: create a drop, list orders.
- A few lines on what to cache and what never to cache during a live drop.

## 4. Explicitly out of scope
Taken directly from section 7 of the brief:
- Numbered stock
- Gifting
- Full back office
- Design-system work
- Scale write-up
- Real payments
- Real email
- Cloud deployment
- Mobile
- Multi-language

## 5. Agreed assumptions

The brief is silent on these. You approved each one. Question numbers are kept so other sections can refer to them.

| # | Topic | Agreed |
|---|---|---|
| Q1 | A succeeded webhook arrives after the reservation expired | If the units are still free, take them and confirm the order. If they were resold, do not confirm; mark the order "paid, not fulfilled — refund needed" and keep it visible in My purchases. Never oversell. |
| Q2 | Purchase statuses | Pending (reserved, awaiting payment), Confirmed, Failed, Expired, plus the Q1 case. |
| Q3 | What shows in My purchases | Pending, failed and expired reservations show too, with their status. The brief asks for a status column, which only makes sense if more than "confirmed" appears. |
| Q4 | Player picks "fail" on the pay page | Units are released right away. Holding them for a failed payment only blocks other players. |
| Q5 | Which time decides if a webhook is "in time" | The time the backend receives it, not a time sent by the provider. |
| Q6 | What "live" means | Live = opening time has passed. A sold-out live drop stays listed, labeled "sold out". There is no closing time, since the brief has none. |
| Q7 | Several reservations by one player on the same offer | Allowed. The brief sets only 1–3 per reservation; a per-player limit is an optional item. |
| Q8 | A drop opens during the demo | Seed opening times relative to seeding time (for example one drop opening a couple of minutes later) and provide a one-step reseed. |
| Q10 | Webhook forgery protection (**only if time is left**) | A simple shared-secret check. The brief lists the webhook signature check as optional, so we do it only after the core is solid. |
| Q11 | Login mechanism | Seeded username and password, with a simple session token. Nothing beyond what the brief needs. |
| Q12 | Currency and amount | One display currency; amount = price × quantity. No real money moves. |
| Q14 | Which actions require login | Reserving, checkout and My purchases need a logged-in player. Browsing offers needs no login. The webhook is called by the mock provider, so it is not a player action. (The brief only says login with 2 seeded players, and that a player cannot see another player's purchases.) |

## 6. Open questions

Not decided yet. All three are for the architecture step.

| # | Question | Proposal |
|---|---|---|
| Q9 | Is the mock provider a separate process or part of the backend? | To decide with you in the architecture step. Either way it must call the webhook over HTTP, so the real path is exercised. |
| Q13 | How does the test control the clock? | The code reads time from one replaceable clock instead of the system clock. This is a design choice, so we confirm it in the architecture step. |
| Q15 | How is a duplicate webhook recognized? (The brief only says a duplicate must not create a second order.) | Each payment outcome carries a unique event ID from the provider. The backend remembers processed IDs and ignores repeats. As a second guard, one reservation can produce at most one order, so even a repeat with a new ID cannot create a second one. For the architecture step. |
