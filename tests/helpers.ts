// Shared test helpers: reset the DB, create logged-in users, call money endpoints,
// and check the accounting rules that must ALWAYS hold.
import { randomUUID } from "node:crypto";
import { expect } from "@jest/globals";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";
import { SYSTEM_WALLET_ID } from "../src/lib/constants.js";

export const api = () => request(app);

// ─── Database reset ──────────────────────────────────────────────────────────
// Empty every table except the SYSTEM wallet (created by a migration), and set its balance back to 0.
// Called in beforeEach, so every test starts from the same clean state.
export async function resetDb(): Promise<void> {
  await prisma.$executeRawUnsafe(`TRUNCATE ledger_entries, transactions, audit_logs RESTART IDENTITY`);
  await prisma.wallet.deleteMany({ where: { kind: "USER" } });
  await prisma.user.deleteMany();
  await prisma.wallet.update({ where: { id: SYSTEM_WALLET_ID }, data: { balance: 0 } });
}

// ─── Users ───────────────────────────────────────────────────────────────────
export interface TestUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  password: string;
  pin: string;
  token: string;
}

let counter = 0;

// Registers + logs in a user (and sets a PIN unless pin: null). Every call gets a unique email/phone.
export async function createUser(opts: { name?: string; pin?: string | null } = {}): Promise<TestUser> {
  counter += 1;
  const name = opts.name ?? `User${counter}`;
  const email = `${name.toLowerCase()}.${counter}@test.dompet`;
  const phone = `+6013${String(1000000 + counter).slice(-7)}`; // +6013 + 7 digits: valid Malaysian mobile
  const password = "secret123";

  const reg = await api().post("/auth/register").send({ name, email, phone, password });
  expect(reg.status).toBe(201);

  const login = await api().post("/auth/login").send({ email, password });
  expect(login.status).toBe(200);
  const token: string = login.body.accessToken;

  const pin = opts.pin === null ? "" : (opts.pin ?? "481920");
  if (opts.pin !== null) {
    const res = await api().post("/auth/pin").set(auth(token)).send({ pin, password });
    expect(res.status).toBe(204);
  }
  return { id: reg.body.user.id, name, email, phone, password, pin, token };
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

// ─── Money helpers (return the raw supertest response) ───────────────────────
export function topUp(user: TestUser, amount: string, key: string = randomUUID()) {
  return api().post("/wallet/topup").set(auth(user.token)).set("Idempotency-Key", key).send({ amount });
}

export function transfer(
  from: TestUser,
  to: string,
  amount: string,
  opts: { key?: string; pin?: string; description?: string } = {},
) {
  return api()
    .post("/wallet/transfer")
    .set(auth(from.token))
    .set("Idempotency-Key", opts.key ?? randomUUID())
    .send({ to, amount, pin: opts.pin ?? from.pin, description: opts.description });
}

export async function balanceOf(user: TestUser): Promise<string> {
  const res = await api().get("/wallet").set(auth(user.token));
  expect(res.status).toBe(200);
  return res.body.balance;
}

// ─── Accounting invariants ───────────────────────────────────────────────────
// These must be true after ANY sequence of operations. If one fails, money was created or lost.
export async function expectBooksBalanced(): Promise<void> {
  const [row] = await prisma.$queryRaw<
    { total: string; mismatched: bigint; bad_success: bigint; bad_failed: bigint; negative: bigint }[]
  >`
    SELECT
      (SELECT COALESCE(SUM(balance), 0)::text FROM wallets) AS total,
      -- every wallet's balance must equal its credits minus its debits
      (SELECT COUNT(*) FROM wallets w WHERE w.balance <> COALESCE((
          SELECT SUM(CASE direction WHEN 'CREDIT' THEN amount ELSE -amount END)
          FROM ledger_entries l WHERE l.wallet_id = w.id), 0)) AS mismatched,
      -- every SUCCESS transaction has exactly 2 ledger entries; FAILED/PENDING have none
      (SELECT COUNT(*) FROM transactions t WHERE status = 'SUCCESS'
          AND (SELECT COUNT(*) FROM ledger_entries l WHERE l.transaction_id = t.id) <> 2) AS bad_success,
      (SELECT COUNT(*) FROM transactions t WHERE status <> 'SUCCESS'
          AND EXISTS (SELECT 1 FROM ledger_entries l WHERE l.transaction_id = t.id)) AS bad_failed,
      (SELECT COUNT(*) FROM wallets WHERE kind = 'USER' AND balance < 0) AS negative`;

  expect(row).toEqual({ total: "0.00", mismatched: 0n, bad_success: 0n, bad_failed: 0n, negative: 0n });
}
