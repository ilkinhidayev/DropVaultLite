# DropVault Lite — Decisions

Draft. It follows `architecture.md`. Each decision lists the options we looked at, what we picked, and what we give up.

## 1. Stock and parallel requests

**Options**
1. One atomic conditional update on the offer's counters, nothing else.
2. Lock the offer row first, then release overdue holds, then run the conditional update.
3. Optimistic version number with retry.
4. Redis counter or script.

**Pick: option 2.** Option 1 alone is not enough once expiry is lazy (decision 2): overdue holds must be released before the check, and two dependent steps cannot be one safe statement. So every stock operation first locks the offer row, which lets one request at a time work on that offer and gives one fixed lock order (offer first, then its reservations), so no deadlocks. Then the conditional update runs (`reserved + sold + quantity <= stock_total`, and the drop is open by our `Clock`, never the database's `now()`). A CHECK constraint (`reserved >= 0`, `sold >= 0`, `reserved + sold <= stock_total`) refuses any oversell even if code is wrong. Only the inventory module writes these counters. The exact steps are in `architecture.md`, section 2.

**We give up:** the lock is held across 3–4 short statements instead of one, and requests for the same offer run one at a time. 200 requests still finish quickly, but one hot offer cannot be spread across workers. We also keep counters next to the reservations, so the tests check that the two never disagree.

## 2. Reservation expiry

**Where it lives:** in PostgreSQL, in the `reservations` table. `expires_at` is written once at creation (now + hold minutes) and never changes, so a reservation cannot be extended.

**Options for how expiry happens**
1. Redis key with a TTL.
2. A background sweeper that expires overdue reservations every few seconds.
3. Lazy expiry: a reservation counts as expired the moment `expires_at` is in the past, and everything that reads or writes stock applies that rule. No timer.

**Pick: option 3.** It meets the requirement that units come back even if nobody opens the page and nothing runs in the background, because time itself does the work. A reservation past `expires_at` no longer holds units for anyone who asks:
- **Reading offers:** available units are calculated with the current time, so they already include units from overdue reservations. The list is correct at the exact second a hold ends.
- **Reserving:** the same transaction first releases the overdue reservations of that offer, then runs the stock update from decision 1. So another player can take those units immediately.
- **Webhooks and My purchases:** an `active` reservation past its time is treated as `expired`.

Redis was rejected because it adds a second system and expiry notifications can be missed. The sweeper was rejected because the units would stay blocked whenever it is late or down, and it means a process that must always run.

**We give up:** the stored `status` and `reserved` counter can be behind reality until something touches that offer, so every query must apply the time check (a raw look at the table can mislead). The offer-list query is also a little more complex. In exchange there is nothing to schedule, and tests simply move the `Clock` forward.

## 3. Webhooks

**Duplicates — options**
1. Remember each webhook's event id and ignore repeats.
2. Rely only on a unique order per reservation.
3. Only check the reservation's status.

**Pick: 1 and 2 together.** The provider gives every payment outcome a unique `eventId`. In one transaction the backend records the id; if it already exists, it does nothing and answers 200. A unique `reservation_id` on `orders` is a second guard if a repeat ever arrives with a new id. Status checks alone are not enough, because two copies arriving at the same moment could both pass the check. If two webhooks for one reservation carry different results, the first final result wins and the later one is ignored.

**Late payment (a `succeeded` webhook after the reservation expired) — options**
1. Always refuse and refund.
2. Always accept (this could oversell, which breaks the core rule).
3. Accept only if the units are still free.

**Pick: option 3.** The webhook runs the same conditional stock update as a normal reserve, adding straight to `sold`:
- **Units still free:** the player gets them and the order is `confirmed`.
- **Someone else already took them:** no confirmation; the order is marked "Paid, needs refund" (`refund_needed`) and shows in My purchases.

Stock rules hold in both cases.

**We give up:** a player can pay and still not get the units. There is no real refund step (real payments are out of scope), so the order only records that a refund is needed. We also store every event id, which grows slowly and is tiny.

## AI workflow


I used Claude Code to build this, and a separate Claude chat as an advisor. The advisor checked Claude Code's output and helped me write prompts.

### How I set it up
- I did not start with code. I made Claude write the requirements, then the architecture, then the decisions, then the plan. I reviewed and changed each one before we moved on.
- Next to every requirement, I had Claude add the section of the brief it comes from. This way nothing extra gets in.
- Then we wrote `CLAUDE.md` with our working rules.
- The risky parts, stock and webhooks, I stopped and reviewed myself.
- The rest Claude built phase by phase, with one commit per phase.

### Where Claude was wrong
- **Stock update.** Claude first said one atomic update on the offer row is enough. Then we chose lazy expiry, and I asked how expired holds stop counting inside that one update. Claude saw it did not work, because expired holds were still in the reserved counter. We changed it: lock the offer first, release expired holds, then check and take, all in one transaction.
- **Does the 200 test work?** To be sure the test really catches oversell, I had Claude remove the stock check for a moment. The test failed. Then we put the check back.

### Smaller things I caught
- Claude added a rule that all pages need login. The brief does not say that, so I removed it.
- Claude edited `AI_LOG.md` after I told it not to.
- Claude added some packages without asking.
- The guard test stayed in the plan after I asked to remove it. In the end I kept it, because it checks the "stock logic in one place" rule.
