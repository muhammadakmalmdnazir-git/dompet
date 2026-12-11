# Dompet

[![CI](https://github.com/muhammadakmalmdnazir-git/dompet/actions/workflows/ci.yml/badge.svg)](https://github.com/muhammadakmalmdnazir-git/dompet/actions/workflows/ci.yml)

A digital wallet for Malaysian Ringgit — an **Express API** and a **React web app** — built to get the hard parts of moving money right: **no lost updates, no double charges, no deadlocks, and books that always balance.**

Users can register, top up through a simulated payment gateway, send money to each other by phone number or email, and withdraw to a bank account. Admins can search users, freeze accounts and review every transaction and audit log.

![Dompet home screen: balance, quick actions and recent activity](docs/screenshots/home.png)

> Dompet is a portfolio project. Payments and bank payouts are simulated; no real money moves.

---

## Contents

- [Highlights](#highlights)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Data model](#data-model)
- [How a transfer stays correct](#how-a-transfer-stays-correct)
- [Design decisions](#design-decisions)
- [The web app](#the-web-app)
- [Getting started](#getting-started)
- [API](#api)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Known limitations](#known-limitations)

---

## Highlights

- **Double-entry ledger.** Every movement writes a DEBIT and a CREDIT. The sum of all wallet balances is always exactly `0.00`, and every balance can be rebuilt from its ledger entries.
- **Concurrency-safe.** Money moves inside database transactions with `SELECT … FOR UPDATE` row locks taken in a fixed order. Ten simultaneous transfers of RM30 from a RM100 wallet: exactly three succeed.
- **Idempotent.** Every money request needs an `Idempotency-Key`. Retrying (or double-clicking) returns the original result instead of charging twice, even when the retries arrive at the same millisecond.
- **Append-only history.** Mistakes are corrected with new entries, never by editing old ones. A rejected bank payout creates a linked `REFUND` transaction.
- **Defence in depth.** PostgreSQL `CHECK` constraints reject negative balances and non-positive amounts even if the application had a bug.
- **Security basics done properly.** bcrypt password and PIN hashing, constant-time login responses, transaction-PIN lockout that holds up against parallel guessing, and audit logs for every sensitive action.
- **A web app that respects the same rules.** The React client sends one idempotency key per payment *attempt*, so retrying after a lost connection can never charge twice.
- **146 automated tests in three layers** — API tests against a real PostgreSQL (including race-condition and deadlock tests), frontend unit/component tests, and end-to-end tests in a real browser — all run by GitHub Actions on every push.

## Screenshots

| | |
|---|---|
| ![Transaction history with filters and pagination](docs/screenshots/history.png) | ![A transfer receipt](docs/screenshots/receipt.png) |
| **History** — filters live in the URL, so Back, refresh and bookmarks work | **Receipt** — the other person's phone is masked |
| ![Send money form](docs/screenshots/send.png) | ![Admin overview: books balanced](docs/screenshots/admin-overview.png) |
| **Send** — by mobile number or email, confirmed with a 6-digit PIN | **Admin overview** — the "books balanced" check, live |

![Admin freezing an account, with a reason saved to the audit log](docs/screenshots/admin-freeze.png)

## Tech stack

| Area | Choice |
|---|---|
| Runtime | Node.js 24, TypeScript 7 (strict) |
| API | Express 5, Zod 4 |
| Database | PostgreSQL 16, Prisma ORM 7 (with the `pg` driver adapter) |
| Auth | JWT (HS256), bcryptjs |
| Web app | React 19, Vite 8, Tailwind CSS 4, React Router 8, TanStack Query 5, React Hook Form |
| Tests | Jest 30 + Supertest (API) · Vitest 5 + Testing Library + MSW (web) · Playwright (end-to-end) |
| Tooling | Docker Compose (dev DB, test DB, Adminer), GitHub Actions, Postman |

## Architecture

```mermaid
flowchart LR
    Web["React web app<br/>(Vite dev server proxies /api)"] -->|HTTP + JSON| MW
    Client["Postman / curl"] -->|HTTP + JSON| MW

    subgraph API["Express 5 API"]
        MW["express.json()<br/>requireAuth / requireAdmin"] --> R["Routes<br/>auth · wallet · admin"]
        R -->|"Zod-validated input"| S["Services<br/>topUp · transfer · withdraw · PIN · admin"]
        S --> E["Central error handler<br/>HttpError · ZodError → JSON"]
    end

    S -->|"Prisma 7 + pg<br/>transactions, FOR UPDATE"| DB[("PostgreSQL 16")]
    S -.->|"simulated"| PG["Payment gateway<br/>(top-ups)"]
    S -.->|"simulated"| BANK["Bank payout<br/>(withdrawals)"]
```

In development the browser only ever talks to the Vite dev server, which forwards `/api/*` to the API — one origin, so no CORS setup is needed.

Routes stay thin: they validate input with Zod and call a service. Services hold the business rules and talk to the database. External calls (the payment gateway and the bank) always happen **outside** database transactions, so no row lock is ever held while waiting on the network.

## Data model

```mermaid
erDiagram
    users ||--o| wallets : "owns (one each)"
    users ||--o{ transactions : initiates
    users ||--o{ audit_logs : "acts in"
    wallets ||--o{ transactions : "sends (from)"
    wallets ||--o{ transactions : "receives (to)"
    wallets ||--o{ ledger_entries : has
    transactions ||--|{ ledger_entries : "1 DEBIT + 1 CREDIT"
    transactions |o--o| transactions : "REFUND of"

    users {
        uuid id PK
        string email UK
        string phone UK "E.164, e.g. +60123456789"
        string password_hash
        string pin_hash
        enum role "USER | ADMIN"
        enum status "ACTIVE | FROZEN"
    }
    wallets {
        uuid id PK
        uuid user_id UK "null for SYSTEM"
        enum kind "USER | SYSTEM"
        decimal balance "DECIMAL(12,2)"
    }
    transactions {
        uuid id PK
        string reference UK "DMP-20261210-7Q4K9X2M"
        enum type "TOPUP | TRANSFER | WITHDRAW | REFUND"
        enum status "PENDING | SUCCESS | FAILED"
        decimal amount
        string idempotency_key "unique per user"
        string request_hash "SHA-256"
        uuid related_transaction_id UK
    }
    ledger_entries {
        bigint id PK
        enum direction "DEBIT | CREDIT"
        decimal amount
        decimal balance_after
    }
    audit_logs {
        bigint id PK
        string action
        jsonb details
        string ip_address
    }
```

**The SYSTEM wallet.** One internal wallet represents "the outside world". A top-up moves money *from* it and a withdrawal moves money *to* it, so every movement has two real sides. Its balance goes negative as money enters Dompet, which is why the sum of all balances is always zero.

| Movement | From | To |
|---|---|---|
| TOPUP | SYSTEM | user |
| TRANSFER | user | user |
| WITHDRAW | user | SYSTEM |
| REFUND | SYSTEM | user (gives back a rejected withdrawal) |

## How a transfer stays correct

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as API
    participant DB as PostgreSQL

    C->>A: POST /wallet/transfer<br/>Idempotency-Key: k1 · {to, amount, pin}
    A->>DB: reserve a PIN attempt (atomic UPDATE)
    A->>A: bcrypt-compare PIN
    A->>DB: BEGIN
    A->>DB: SELECT … FROM wallets WHERE id IN (a, b)<br/>ORDER BY id FOR UPDATE
    Note over A,DB: other transfers touching these wallets wait here
    A->>DB: INSERT transaction (unique user + key)
    Note over A,DB: same key again → unique violation → replay the original result
    A->>DB: read sender balance (after locking)
    alt enough money
        A->>DB: UPDATE balances · INSERT 2 ledger entries · INSERT audit log
        A->>DB: COMMIT
        A-->>C: 201 Created
    else not enough
        A->>DB: ROLLBACK
        A->>DB: INSERT FAILED transaction (no ledger entries)
        A-->>C: 422 INSUFFICIENT_FUNDS
    end
```

## Design decisions

### Money is never a float
Amounts are `DECIMAL(12,2)` in PostgreSQL, `Prisma.Decimal` in code and strings in JSON (`"50.00"`). Input like `0.1 + 0.2` (which JavaScript turns into `0.30000000000000004`) is rejected rather than silently rounded.

### Row locks, taken in a fixed order, before anything else
Each money operation starts with `SELECT … FOR UPDATE` on every wallet it touches, ordered by id.

- **Why lock?** Without a lock, two requests can both read "balance = 100", both pass the balance check and both spend it. A small demo of exactly this race showed ten "successful" RM30 transfers from a RM100 wallet.
- **Why a fixed order?** If Alice → Bob locks Alice first while Bob → Alice locks Bob first, each waits for the other forever. Always locking the lower id first makes them queue instead.
- **Why first?** An early version inserted the transaction row *before* locking. Inserting a row with foreign keys makes PostgreSQL take a shared `KEY SHARE` lock on the referenced wallets, so two transfers could each hold a shared lock the other needed: a deadlock. The test suite caught it (`deadlock detected`), and moving the `FOR UPDATE` to the very first statement fixed it. A regression test now guards against it.

### Idempotency keys, enforced by the database
Clients send an `Idempotency-Key` header. `UNIQUE (initiated_by_id, idempotency_key)` means only one request per key can ever be recorded, so the database settles races, not a "check then insert" in application code. A SHA-256 hash of the request body is stored too: reusing a key for a *different* request returns `422` instead of the wrong result. The PIN is deliberately excluded from that hash, since only a million PINs exist and the hash could be brute-forced back to the PIN.

### External calls never happen inside a database transaction
- **Top-up:** reserve the key with a `PENDING` row, call the gateway, then move the money in a short transaction.
- **Withdrawal:** move the money *first* (so it can't be spent twice while the bank is working), call the bank, then mark it `SUCCESS`, or add a linked `REFUND` if the bank rejects it.

### History is append-only
Ledger entries are never updated or deleted. A failed payout keeps its original DEBIT and gets a separate `REFUND` (SYSTEM → user), linked through a unique `related_transaction_id`, so a withdrawal can be refunded at most once. The statement reads like a bank's: *−RM30 withdrawal, +RM30 refund*.

### Security
- **Passwords and PINs** are bcrypt-hashed (cost 12). Passwords are limited to 72 bytes because bcrypt silently ignores the rest.
- **Login** returns the same `401` for an unknown email and a wrong password, and runs bcrypt in both cases so response times don't reveal which emails exist. Frozen accounts are only reported after a correct password.
- **JWTs** contain only the user id, are verified with a pinned algorithm (`HS256`) and expire after one hour. The user is re-loaded on every request, so freezing an account takes effect immediately.
- **Transaction PIN:** setting it requires the account password, weak PINs (`000000`, `123456`, …) are rejected, and five wrong attempts lock transfers and withdrawals for 15 minutes. Each attempt is *reserved* with an atomic `UPDATE` before bcrypt runs, so firing 20 guesses in parallel still only checks five.
- **Least exposure:** users only ever see their own wallet and transactions (ownership is part of every query; other people's receipts return `404`). Counterparty phone numbers are masked (`+6012***6789`). Errors never include stack traces.
- **Audit log** for registrations, logins, failed logins, PIN changes and lockouts, every money movement, and admin freeze/unfreeze (who did it, to whom, and why).
- **Database constraints** as a last line of defence: user balances can't go negative, amounts must be positive, and a transfer can't have the same sender and receiver.

### Errors are predictable
Every error is JSON with a human-readable `error` and, where useful, a stable machine-readable `code` (`INSUFFICIENT_FUNDS`, `PIN_LOCKED`, `IDEMPOTENCY_KEY_REUSED`, …) that a frontend can switch on. Validation errors list every bad field at once.

## The web app

The React client in [`web/`](web/) covers everything a user and an admin need: register and log in, top up, send, withdraw, set a PIN, browse history, open receipts, and (for admins) users, freezing, all transactions and the audit log. A few decisions worth calling out:

- **Client-side idempotency.** A small hook gives each payment *attempt* one `Idempotency-Key`. The same request sent again (after a network error) reuses it, so the API replays the first result; changing the amount, or a completed payment, starts a new key. The button is also disabled while a request is in flight.
- **Three kinds of error, handled differently.** If the API recorded a failed transaction (declined, insufficient funds, bank rejection) the form links to its receipt; if the outcome is unknown (no response, 5xx) it says retrying is safe; field errors (wrong PIN, unknown recipient) appear under the right input.
- **Filters in the URL**, not component state, so Back, refresh and bookmarks work. A shared hook avoids the classic *stale closure* bug where two quick filter changes overwrite each other (found by an end-to-end test, now covered by a regression test).
- **Sessions.** The token lives in `sessionStorage`. The app tells apart *"you logged out"* (start on Home), *"your session expired"* (return to the same page with a message) and *"the API is down"* (a "Can't reach Dompet — Try again" screen that keeps you logged in).
- **Accessible forms.** Every label is linked to its input, hints and errors use `aria-describedby`, and dialogs use the native `<dialog>` element. This also makes the tests simpler — they find fields the way a screen reader does.
- **Code splitting.** Money and admin pages are lazy-loaded, so the first page load stays small.

## Getting started

### Prerequisites
- Node.js 24 (an `.nvmrc` is included: `nvm use`)
- Docker with Docker Compose

### Run it

```bash
git clone https://github.com/muhammadakmalmdnazir-git/dompet.git
cd dompet
nvm use
npm install
npm install --prefix web

cp .env.example .env
# edit .env: set POSTGRES_PASSWORD (and the same password inside both database URLs),
# and set JWT_SECRET to the output of:  openssl rand -hex 32

npm run db:generate # generate the typed Prisma client
npm run db:reset    # start Postgres, apply migrations, load demo data
npm run dev:all     # API on http://localhost:3000 + web app on http://localhost:5173
```

Open **http://localhost:5173** and log in with one of the demo accounts below.

### Or run everything in Docker

The API and the web app also ship as Docker images: the API on a slim Node 24 image (non-root, healthcheck, graceful shutdown), the web app as static files served by **nginx**, which also proxies `/api` to the API — so the browser still talks to a single origin.

```bash
cp .env.example .env     # same .env as above
npm run app:up           # build images, migrate, start db + api + web, wait until healthy
npm run app:seed         # optional: demo accounts
npm run app:smoke        # optional: smoke-test the running stack
```

Open **http://localhost:8000**. `npm run app:logs` follows the logs, `npm run app:down` stops it.

```mermaid
flowchart LR
    Browser -->|":8000"| Web["web<br/>nginx: static files + /api proxy"]
    Web -->|"/api → :3000"| Api["api<br/>Node 24, non-root"]
    Migrate["migrate<br/>prisma migrate deploy, then exits"] --> Db[("db<br/>PostgreSQL 16")]
    Api --> Db
```

The `api` container only starts after the one-shot `migrate` container has applied all migrations successfully, and it is not published on a host port — the only way in is through nginx. These services use the Compose profile `app`, so `npm run db:up` still starts just the databases for local development.

Check it's up:

```bash
curl localhost:3000/health
# {"status":"ok","db":"up"}
```

### Demo data
`npm run db:seed` (also run by `db:reset`) creates these accounts. The password and PIN come from `SEED_PASSWORD` and `SEED_PIN` in your `.env`.

| Email | Role | Balance |
|---|---|---|
| `admin@dompet.test` | ADMIN | 0.00 |
| `alice@dompet.test` | USER | 475.00 |
| `bob@dompet.test` | USER | 325.00 |
| `carol@dompet.test` | USER | 150.00 |

The seed moves money through the real top-up and transfer services, so the ledger stays consistent. It uses fixed idempotency keys, so running it twice changes nothing.

### Services and ports

| Service | Port | Notes |
|---|---|---|
| Web app | 5173 | `npm run web` (or `dev:all`) — proxies `/api` to the API |
| Web app in Docker | 8000 | `npm run app:up` — nginx; the API container has no host port |
| API | 3000 | `npm run dev` (or `dev:all`) |
| PostgreSQL (dev) | 5432 | data kept in a Docker volume |
| PostgreSQL (test) | 5433 | in-memory (tmpfs), empty after every restart |
| Adminer | 8081 | database browser: System **PostgreSQL**, Server **db** |
| E2E API / web | 3100 / 5180 | started by Playwright against the test DB, so they never clash with the above |

### npm scripts

| Script | What it does |
|---|---|
| `dev:all` | Run the API **and** the web app together (Ctrl+C stops both) |
| `dev` / `web` | Run only the API / only the web app |
| `build` / `start` | Compile to `dist/` / run the compiled build |
| `typecheck` | Type-check the app and the tests |
| `test` | Run the API test suite (Jest) against the test database |
| `e2e` / `e2e:ui` | Run the end-to-end tests / open Playwright's interactive UI |
| `db:up` / `db:down` | Start / stop the Docker services |
| `db:migrate` | Create and apply a new migration (development) |
| `db:seed` | Load demo data (safe to repeat) |
| `db:reset` | ⚠️ Delete all dev data, re-migrate and re-seed |
| `db:studio` | Open Prisma Studio |
| `app:up` / `app:down` | Build and start / stop the full stack in Docker |
| `app:seed` / `app:smoke` / `app:logs` | Seed it, smoke-test it, follow its logs |

Inside `web/`: `npm run dev`, `build`, `typecheck`, `lint`, `test` (Vitest) and `test:watch`.

## API

All bodies are JSON. Protected routes need `Authorization: Bearer <token>` from `POST /auth/login`. Money routes need an `Idempotency-Key` header (any unique string, e.g. a UUID).

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | — | API and database status |
| POST | `/auth/register` | — | Create an account and its wallet |
| POST | `/auth/login` | — | Get a 1-hour access token |
| GET | `/auth/me` | user | Current user (includes `hasPin`) |
| POST | `/auth/pin` | user | Set or change the 6-digit transaction PIN (needs the password) |
| GET | `/wallet` | user | Balance |
| POST | `/wallet/topup` | user · key | Top up RM1–5,000 through the simulated gateway |
| POST | `/wallet/transfer` | user · key · PIN | Send RM1–5,000 to a phone number or email |
| POST | `/wallet/withdraw` | user · key · PIN | Withdraw RM10–5,000 to a Malaysian bank account |
| GET | `/wallet/transactions` | user | History: `page`, `limit`, `type`, `from`, `to` |
| GET | `/wallet/transactions/:reference` | user | One receipt |
| GET | `/admin/summary` | admin | User counts, total balances, today's activity |
| GET | `/admin/users` | admin | Search users: `search`, `status`, `role`, paging |
| POST | `/admin/users/:id/freeze` | admin | Freeze an account (`reason` required) |
| POST | `/admin/users/:id/unfreeze` | admin | Unfreeze an account |
| GET | `/admin/transactions` | admin | All transactions: `type`, `status`, `from`, `to`, `search` |
| GET | `/admin/audit-logs` | admin | Audit trail: `action`, `userId`, `from`, `to` |

### Example: send money

```bash
curl -X POST localhost:3000/wallet/transfer \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"to":"017-100 0003","amount":"25.00","pin":"481920","description":"Lunch"}'
```

```json
{
  "transaction": {
    "reference": "DMP-20261210-7Q4K9X2M",
    "type": "TRANSFER",
    "status": "SUCCESS",
    "direction": "DEBIT",
    "amount": "25.00",
    "currency": "MYR",
    "description": "Lunch",
    "balanceAfter": "450.00",
    "counterparty": { "name": "Bob Kumar", "phone": "+6017***0003" },
    "relatedReference": null,
    "createdAt": "2026-12-10T08:15:02.481Z"
  }
}
```

Sending the same request again with the same `Idempotency-Key` returns this exact response with an `Idempotent-Replayed: true` header, and no second transfer is made.

### Simulated failures
| Trigger | Result |
|---|---|
| Top-up of exactly **RM13.13** | Payment gateway declines → `402`, transaction `FAILED` |
| Withdrawal to account **0000000000** | Bank rejects → `422 PAYOUT_REJECTED`, money refunded |

### Postman
Import `postman/dompet.postman_collection.json` and `postman/dompet.local.postman_environment.json`. The collection logs in, saves tokens, generates idempotency keys and checks every response. Run it from the app, or from the terminal:

```bash
npx newman run postman/dompet.postman_collection.json -e postman/dompet.local.postman_environment.json
```

## Testing

**146 tests in three layers**, each catching a different kind of bug:

| Layer | Tool | Tests | Runs against |
|---|---|---|---|
| API | Jest + Supertest | 86 | the real Express app and a real PostgreSQL (port 5433) |
| Web | Vitest + Testing Library + MSW | 38 | the React code alone, with MSW playing the API |
| End-to-end | Playwright (Chromium) | 22 | the web app + API + test database, clicking through a real browser |

```bash
npm run db:up          # the test database must be running
npm test               # API
npm test --prefix web  # web
npx playwright install --with-deps chromium   # once
npm run e2e            # end-to-end (starts its own API + web app)
```

API and end-to-end tests use the test database only — the setup refuses to start if `TEST_DATABASE_URL` equals `DATABASE_URL`.

What they cover, beyond the usual happy paths and validation errors:

- **Races:** 10 simultaneous RM30 transfers from RM100 → exactly 3 succeed; withdrawals and transfers competing for the same balance; 10 identical requests with one idempotency key → one movement.
- **Deadlocks:** users sending to each other at the same moment.
- **Lost responses:** the server processes a top-up but the browser never hears back; the retry sends the same key, gets a replay, and the money arrives exactly once (end-to-end, and as a component test with MSW).
- **Security:** 20 parallel wrong PINs → at most 5 checked; a user frozen *after* logging in is blocked immediately; nobody can read someone else's receipt.
- **Accounting invariants, checked after every money test:** all balances sum to `0.00`; every balance equals its ledger; every transaction has exactly one DEBIT and one CREDIT of its amount; failed transactions moved nothing (or were refunded); nothing is left `PENDING`.

Several of these tests were written *because* they caught a real bug during development — a deadlock between foreign-key and row locks, and a stale-closure bug in the URL filters — and each was checked by temporarily putting the bug back and watching the test fail.

**CI:** GitHub Actions runs four jobs in parallel on every push and pull request — *API* (typecheck, build, Jest against a PostgreSQL 16 service), *Web* (typecheck, lint, Vitest, build), *End-to-end* (Playwright, uploading screenshots and traces when something fails) and *Docker* (build both images, start the stack, smoke-test it through nginx).

## Project structure

```
src/                          API
├── app.ts                    Express app (no listen, so tests can import it)
├── server.ts                 Starts the server, graceful shutdown
├── config/env.ts             .env validated with Zod at startup
├── db.ts                     Shared Prisma client
├── lib/                      Small shared helpers: money, JWT, passwords, idempotency,
│                             references, audit log, dates, pagination, simulated gateways
├── middleware/               requireAuth / requireAdmin, error handler
└── modules/
    ├── auth/                 register, login, me, PIN
    ├── wallet/               balance, top-up, transfer, withdraw, history
    └── admin/                users, freeze, transactions, audit logs, summary
prisma/
├── schema.prisma             Data model
├── migrations/               SQL migrations (including hand-written CHECK constraints)
└── seed.ts                   Idempotent demo data
tests/                        API tests (Jest + Supertest) and helpers
web/                          React web app (Vite)
├── src/auth/                 token storage, AuthProvider, route guards
├── src/lib/                  API client, query hooks, idempotency hook, URL filters, formatting
├── src/components/           UI building blocks, filters, pagination, transaction list
├── src/pages/                user pages; pages/admin/ for the admin area
└── src/test/                 Vitest setup, MSW server, render helper (tests sit next to the code)
e2e/                          Playwright end-to-end tests
scripts/docker-smoke.sh       smoke test for the Docker stack
Dockerfile                    API image (multi-stage: build -> slim non-root runtime)
web/Dockerfile, nginx.conf    web image (Vite build -> nginx with /api proxy)
playwright.config.ts          starts the API + web app for e2e
postman/                      Postman collection and environment
.github/workflows/ci.yml      Continuous integration
```

## Known limitations

These are deliberate scope cuts for a portfolio project, and where I would go next:

- **Crash recovery for in-flight payments.** If the server stopped during a gateway or bank call, that transaction would stay `PENDING`. Production systems run a reconciliation job that asks the provider what happened and finishes or refunds it.
- **Sessions.** There are no refresh tokens or server-side logout; access tokens simply expire after an hour. The web app keeps the token in `sessionStorage`; an httpOnly cookie (with CSRF protection) would be the stronger option.
- **Rate limiting.** Login and registration are not rate-limited yet (the PIN has its own lockout).
- **Pagination.** History uses offset pagination; cursor-based pagination would scale better for very long histories.
- **Single currency.** Everything is MYR.
- **Deployment.** Production-style Docker images exist and run with Docker Compose, but there's no hosted demo yet (and no HTTPS/TLS setup, which a public deployment would need).
