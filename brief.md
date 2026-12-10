# Appcharge Full Stack Developer — AI Build Test Task (Lite)

Source: `AC10_FullStack_DropVault_Lite_Candidate_Brief (1).pdf` (5 pages, dated Dec 3, 2026, from Evgeny, "Candidate brief"). This file is a full transcription of it.

## 1. The mission

Build **DropVault Lite**: a small store for limited in-game offer drops. A drop has a fixed number of units and opens at a set time. Players reserve units for a short window, and the purchase completes only when the payment provider confirms it.

### Ground rules
- **AI is mandatory.** Build it with Claude (Claude Code) as the main development tool. They want to see how you direct AI, review its output and keep the result correct.
- **Submissions without `CLAUDE.md` and a real commit history are rejected.** You own every line in the repo.
- **Stack:** React + TypeScript, Node.js + TypeScript. Everything else is up to you.
- **Effort:** 2–4 hours in total.
- **Deadline:** submit within 2 days of receiving the task. Late submissions are not reviewed.
- **Start from an empty repo.** No starter kits or admin templates. UI libraries and a bare scaffold (for example Vite) are fine.
- **Full stack:** frontend and backend are both reviewed.
- **Use only this brief.** If you have seen scoring criteria or review notes for this test or an earlier version of it, from any source, do not use them and tell them. Using them leads to rejection.

### Scope for 2–4 hours

| Level | What | Expectation |
|---|---|---|
| Must work | Offer list with search and filters, reservation with countdown and expiry, checkout confirmed by a mock payment webhook, login with My purchases, two proof tests | Running and demoable. Plain UI is fine; correct is required |
| Must be decided, in writing | Inventory and concurrency, reservation expiry, webhook handling | A few lines each in `DECISIONS.md` |
| Optional | Anything in section 6 | Only once the core is solid |

A plain UI with a correct inventory core beats a polished UI that sells more units than exist. If you run out of time, **cut from the bottom up and say what you cut.**

## 2. What to build

### 2.1 Offer list
- Seed about **40 offers across 2 games**, each with a category (**currency pack, skin, bundle**), price, opening time and stock. **At least one drop opens during your demo.**
- **Search by name.** Filter by **game, category and opening date range**, and show **only live drops**. Any date picker is fine; a library component is OK.
- **Upcoming drops show a countdown.** A drop cannot be reserved before it opens.

### 2.2 Reservation
- **Pooled stock only:** N identical units per offer.
- Reserving holds **1–3 units** for **X minutes (configurable, default 5)** while the player sees a countdown. A multi-unit reservation is **all-or-nothing**.
- A reservation **cannot be extended or renewed.** When the window ends, the units go back to stock for everyone.
- If the purchase is not confirmed in time, the reservation expires and the units return to stock.
- **Stock never goes below zero, and sold + reserved never exceeds stock. This is the core of the task.**

### 2.3 Checkout and payment webhook
- **Mock payment provider:** a fake pay page (succeed / fail), after which the provider calls your backend with a webhook.
- A purchase is confirmed **only by the webhook**, never by the browser redirect.
- The same webhook may arrive more than once. **A duplicate must not create a second order.**

### 2.4 Login and My purchases
- Login with **2 seeded players.** No registration needed.
- **My purchases:** offer, quantity, time, status.
- A player **cannot see another player's purchases** (enforced on the server).

## 3. Required tests

| KPI | Target | Test |
|---|---|---|
| No oversell | Confirmed units never exceed stock | 200 parallel reserve attempts from different players on an offer with 20 units give exactly 20 successful reservations (the test creates its own players) |
| Expiry and duplicate webhook | Same result every run | With a controlled clock and no real waiting: an unpaid reservation expires and its units return; a webhook delivered twice gives one order |

## 4. Decisions you must make

Each needs a short entry in `DECISIONS.md`: **the options you considered, your choice, and the trade-off you accepted.**

1. **Inventory and concurrency:** how you stop stock from going negative under parallel requests (atomic conditional update, row lock, optimistic version, Redis script…).
2. **Reservation expiry:** where reservation state lives and how expiry fires (TTL, sweeper, lazy expiry on read…).
3. **Webhooks:** how you make them idempotent, and what happens when a `succeeded` webhook arrives after the reservation already expired and the units were resold.

Also add a short **AI workflow section**: how you set Claude up, and **one example where Claude was wrong and how you caught it.**

## 5. Deliverables

One **public GitHub repository** with:

1. Working frontend, backend and mock payment provider, seed data and the two tests.
2. `README.md`: what it is, how to run it in **3 commands or fewer** (for example `docker compose up` or npm scripts), test logins, what you cut.
3. `DECISIONS.md`: the three decisions and the AI workflow section.
4. `AI_LOG.md`: the main prompts you gave Claude, **word for word and in order.** Exported Claude Code sessions are fine too.
5. Your `CLAUDE.md`.

**Keep the commit history real. Do not squash it.**

## 6. Optional, if time is left
- QR code on each purchase receipt.
- Live stock for other players (polling, SSE or WebSocket).
- Per-player purchase limit.
- Webhook signature check.
- A minimal admin page: create a drop, list orders.
- A few lines on what you would cache and what you would never cache during a live drop.

## 7. Out of scope
Numbered stock, gifting, full back office, design-system work, scale write-up, real payments, real email, cloud deployment, mobile, multi-language.

## 8. How we review
1. **We run it.** They start your system from the README, then run your tests and their own checks against it. This stage is **pass or fail.**
2. **Live session (45 min).** You walk them through your code and decisions, then work on your own system live with Claude. Your result comes from this session.

Your written answers are not scored on their own. They must match your code, and they will question you on them live.

---

## Notes for us (not part of the PDF)
- The brief names the log file `AI_LOG.md`; our working log is currently `ai_log.md`. Needs a decision on the final name (the brief wants prompts word for word and in order).
- Our local `claude.md` is empty; the brief requires a real `CLAUDE.md`.
- This folder is not a git repo yet; a real, non-squashed commit history is required.
