import { execSync } from "node:child_process";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { prisma } from "../src/db.js";
import { api, auth, createUser, expectBooksBalanced, resetDb, topUp, transfer, withdraw, type TestUser } from "./helpers.js";

beforeEach(resetDb);
afterEach(expectBooksBalanced);
afterAll(() => prisma.$disconnect());

async function createAdmin(): Promise<TestUser> {
  const admin = await createUser({ name: "Admin", pin: null });
  await prisma.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });
  return admin;
}

const get = (admin: TestUser, path: string) => api().get(path).set(auth(admin.token));
const post = (admin: TestUser, path: string, body: object) => api().post(path).set(auth(admin.token)).send(body);

describe("access control", () => {
  it.each(["/admin/summary", "/admin/users", "/admin/transactions", "/admin/audit-logs"])(
    "GET %s is 403 for a normal user and 401 without a token",
    async (path) => {
      const user = await createUser({ pin: null });
      expect((await api().get(path).set(auth(user.token))).status).toBe(403);
      expect((await api().get(path)).status).toBe(401);
    },
  );
});

describe("GET /admin/users", () => {
  it("lists users with balance, newest first, paginated", async () => {
    const admin = await createAdmin();
    const alice = await createUser({ name: "Alice" });
    await topUp(alice, "42.50");
    await createUser({ name: "Bob" });

    const res = await get(admin, "/admin/users?limit=2");
    expect(res.status).toBe(200);
    expect(res.body.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(res.body.data[0].name).toBe("Bob");
    expect(res.body.data[1]).toMatchObject({ name: "Alice", balance: "42.50", phone: alice.phone, pinLocked: false });
  });

  it("searches by name, email or phone (any format), and filters by status/role", async () => {
    const admin = await createAdmin();
    const alice = await createUser({ name: "Alice" });
    await createUser({ name: "Bob" });
    const local = `0${alice.phone.slice(3, 5)}-${alice.phone.slice(5, 8)} ${alice.phone.slice(8)}`; // 013-100 0002

    for (const search of ["alice", "ALI", alice.email.split("@")[0]!, local]) {
      const res = await get(admin, `/admin/users?search=${encodeURIComponent(search)}`);
      expect(res.body.data.map((u: { name: string }) => u.name)).toEqual(["Alice"]);
    }
    expect((await get(admin, "/admin/users?role=ADMIN")).body.data).toHaveLength(1);
    expect((await get(admin, "/admin/users?status=FROZEN")).body.data).toHaveLength(0);
  });
});

describe("freeze / unfreeze", () => {
  it("freezing blocks the user immediately; unfreezing restores access; both are audited", async () => {
    const admin = await createAdmin();
    const alice = await createUser({ name: "Alice" });

    const frozen = await post(admin, `/admin/users/${alice.id}/freeze`, { reason: "Suspicious activity" });
    expect(frozen.status).toBe(200);
    expect(frozen.body.user.status).toBe("FROZEN");
    expect((await api().get("/wallet").set(auth(alice.token))).status).toBe(403); // her token still valid, but blocked

    const again = await post(admin, `/admin/users/${alice.id}/freeze`, { reason: "Again" });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("ALREADY_FROZEN");

    const unfrozen = await post(admin, `/admin/users/${alice.id}/unfreeze`, { reason: "Verified by phone" });
    expect(unfrozen.status).toBe(200);
    expect((await api().get("/wallet").set(auth(alice.token))).status).toBe(200);

    // Newest first. (The admin's own earlier register/login entries come after these two.)
    const logs = await get(admin, `/admin/audit-logs?userId=${admin.id}&limit=2`);
    expect(logs.body.data.map((l: { action: string }) => l.action)).toEqual(["admin.user_unfrozen", "admin.user_frozen"]);
    expect(logs.body.data[1].details).toEqual({ targetUserId: alice.id, reason: "Suspicious activity" });
  });

  it("refuses to freeze yourself or another admin (403)", async () => {
    const admin = await createAdmin();
    const otherAdmin = await createAdmin();

    const self = await post(admin, `/admin/users/${admin.id}/freeze`, { reason: "oops" });
    const other = await post(admin, `/admin/users/${otherAdmin.id}/freeze`, { reason: "power struggle" });
    expect([self.status, self.body.code]).toEqual([403, "CANNOT_FREEZE_SELF"]);
    expect([other.status, other.body.code]).toEqual([403, "CANNOT_FREEZE_ADMIN"]);
  });

  it("validates the request", async () => {
    const admin = await createAdmin();
    const alice = await createUser();
    expect((await post(admin, `/admin/users/${alice.id}/freeze`, { reason: "" })).status).toBe(400); // reason required
    expect((await post(admin, "/admin/users/not-a-uuid/freeze", { reason: "test" })).status).toBe(400);
    expect((await post(admin, `/admin/users/${crypto.randomUUID()}/freeze`, { reason: "test" })).status).toBe(404);
    expect((await post(admin, `/admin/users/${alice.id}/unfreeze`, { reason: "test" })).status).toBe(409); // not frozen
  });

  it("only one of two simultaneous freezes succeeds (one audit entry)", async () => {
    const admin = await createAdmin();
    const alice = await createUser();
    const results = await Promise.all([
      post(admin, `/admin/users/${alice.id}/freeze`, { reason: "first" }),
      post(admin, `/admin/users/${alice.id}/freeze`, { reason: "second" }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.auditLog.count({ where: { action: "admin.user_frozen" } })).toBe(1);
  });
});

describe("GET /admin/transactions", () => {
  it("lists everyone's transactions with both parties, and filters them", async () => {
    const admin = await createAdmin();
    const alice = await createUser({ name: "Alice" });
    const bob = await createUser({ name: "Bob" });
    await topUp(alice, "100.00");
    const ref = (await transfer(alice, bob.email, "30.00")).body.transaction.reference;
    await withdraw(bob, "10.00", { accountNumber: "0000000000" }); // rejected -> WITHDRAW FAILED + REFUND

    const all = await get(admin, "/admin/transactions");
    expect(all.body.pagination.total).toBe(4);

    const byRef = await get(admin, `/admin/transactions?search=${ref.toLowerCase()}`);
    expect(byRef.body.data).toHaveLength(1);
    expect(byRef.body.data[0]).toMatchObject({
      type: "TRANSFER",
      amount: "30.00",
      from: { name: "Alice", email: alice.email },
      to: { name: "Bob", email: bob.email },
    });

    const topups = await get(admin, "/admin/transactions?type=TOPUP");
    expect(topups.body.data[0].from).toEqual({ name: "SYSTEM" });

    const failed = await get(admin, "/admin/transactions?status=FAILED");
    expect(failed.body.data.map((t: { type: string }) => t.type)).toEqual(["WITHDRAW"]);
    expect(failed.body.data[0].relatedReference).toMatch(/^DMP-/); // points to its refund

    const bobs = await get(admin, `/admin/transactions?search=${encodeURIComponent(bob.email)}`);
    expect(bobs.body.pagination.total).toBe(3); // the transfer, his withdrawal, his refund

    expect((await get(admin, "/admin/transactions?from=2020-01-01&to=2020-12-31")).body.pagination.total).toBe(0);
    expect((await get(admin, "/admin/transactions?type=BOGUS")).status).toBe(400);
  });
});

describe("GET /admin/audit-logs", () => {
  it("filters by action and paginates", async () => {
    const admin = await createAdmin();
    await createUser();
    await api().post("/auth/login").send({ email: "nobody@test.dompet", password: "whatever1" });

    const failed = await get(admin, "/admin/audit-logs?action=auth.login_failed");
    expect(failed.body.data).toHaveLength(1);
    expect(failed.body.data[0]).toMatchObject({ action: "auth.login_failed", userId: null, user: null });
    expect(typeof failed.body.data[0].id).toBe("string"); // BigInt sent as a string

    const page = await get(admin, "/admin/audit-logs?limit=1");
    expect(page.body.data).toHaveLength(1);
    expect(page.body.pagination.total).toBeGreaterThan(1);
  });
});

describe("GET /admin/summary", () => {
  it("counts users, sums balances and today's transactions", async () => {
    const admin = await createAdmin();
    const alice = await createUser();
    const bob = await createUser();
    await topUp(alice, "100.00");
    await topUp(bob, "50.00");
    await transfer(alice, bob.email, "20.00");
    await topUp(alice, "13.13"); // declined -> FAILED
    await post(admin, `/admin/users/${bob.id}/freeze`, { reason: "test" });

    const res = await get(admin, "/admin/summary");
    expect(res.status).toBe(200);
    expect(res.body.users).toEqual({ total: 3, active: 2, frozen: 1 });
    expect(res.body.balances).toEqual({ totalUserBalance: "150.00", systemWalletBalance: "-150.00", booksBalanced: true });
    expect(res.body.transactionsToday).toMatchObject({
      total: 4,
      successful: 3,
      volumeByType: { TOPUP: "150.00", TRANSFER: "20.00" },
    });
  });
});

describe("seed script", () => {
  it("creates the demo data and is safe to run twice", async () => {
    const runSeed = () => execSync("npx tsx prisma/seed.ts", { env: process.env, stdio: "pipe" }).toString();

    expect(runSeed()).toContain("Seed done");
    const second = runSeed();
    expect(second).toContain("already seeded, replayed");

    const users = await prisma.user.findMany({ select: { email: true, role: true }, orderBy: { email: "asc" } });
    expect(users).toEqual([
      { email: "admin@dompet.test", role: "ADMIN" },
      { email: "alice@dompet.test", role: "USER" },
      { email: "bob@dompet.test", role: "USER" },
      { email: "carol@dompet.test", role: "USER" },
    ]);
    const balance = async (email: string) =>
      (await prisma.wallet.findFirstOrThrow({ where: { user: { email } } })).balance.toFixed(2);
    expect(await balance("alice@dompet.test")).toBe("475.00"); // 500 - 25, NOT 950: the 2nd run replayed
    expect(await balance("bob@dompet.test")).toBe("325.00");
    expect(await prisma.transaction.count()).toBe(4);

    // Seeded users can log in with SEED_PASSWORD.
    const login = await api().post("/auth/login").send({ email: "alice@dompet.test", password: process.env.SEED_PASSWORD });
    expect(login.status).toBe(200);
  });
});
