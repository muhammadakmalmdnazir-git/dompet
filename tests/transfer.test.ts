import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { prisma } from "../src/db.js";
import { balanceOf, createUser, expectBooksBalanced, resetDb, topUp, transfer, type TestUser } from "./helpers.js";

beforeEach(resetDb);
afterEach(expectBooksBalanced);
afterAll(() => prisma.$disconnect());

// Alice starts with RM100, Bob with RM0.
async function aliceAndBob(): Promise<{ alice: TestUser; bob: TestUser }> {
  const alice = await createUser({ name: "Alice" });
  const bob = await createUser({ name: "Bob" });
  expect((await topUp(alice, "100.00")).status).toBe(201);
  return { alice, bob };
}

describe("POST /wallet/transfer", () => {
  it("moves money and shows each side from their own point of view", async () => {
    const { alice, bob } = await aliceAndBob();
    const res = await transfer(alice, bob.phone, "30.00", { description: "Nasi lemak" });

    expect(res.status).toBe(201);
    expect(res.body.transaction).toMatchObject({
      type: "TRANSFER",
      status: "SUCCESS",
      direction: "DEBIT",
      amount: "30.00",
      balanceAfter: "70.00",
      description: "Nasi lemak",
      counterparty: { name: "Bob", phone: `${bob.phone.slice(0, 5)}***${bob.phone.slice(-4)}` },
    });
    expect(await balanceOf(alice)).toBe("70.00");
    expect(await balanceOf(bob)).toBe("30.00");
  });

  it("finds the recipient by email or by any phone format", async () => {
    const { alice, bob } = await aliceAndBob();
    const local = `0${bob.phone.slice(3, 5)}-${bob.phone.slice(5, 8)} ${bob.phone.slice(8)}`; // e.g. 013-100 0002

    expect((await transfer(alice, bob.email.toUpperCase(), "1.00")).status).toBe(201);
    expect((await transfer(alice, local, "1.00")).status).toBe(201);
    expect(await balanceOf(bob)).toBe("2.00");
  });

  it.each([
    ["yourself", (a: TestUser) => a.email, 400, "SELF_TRANSFER"],
    ["an unknown phone", () => "019-999 9999", 404, "RECIPIENT_NOT_FOUND"],
    ["something that is not a phone or email", () => "hello", 400, "INVALID_RECIPIENT"],
  ])("rejects sending to %s", async (_label, to, status, code) => {
    const { alice } = await aliceAndBob();
    const res = await transfer(alice, to(alice), "1.00");
    expect(res.status).toBe(status);
    expect(res.body.code).toBe(code);
  });

  it("rejects a frozen recipient (422)", async () => {
    const { alice, bob } = await aliceAndBob();
    await prisma.user.update({ where: { id: bob.id }, data: { status: "FROZEN" } });
    const res = await transfer(alice, bob.email, "1.00");
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("RECIPIENT_UNAVAILABLE");
  });

  it("records insufficient funds as FAILED, moves nothing, and replays the same failure", async () => {
    const { alice, bob } = await aliceAndBob();
    const key = randomUUID();

    const res = await transfer(alice, bob.email, "100.01", { key });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("INSUFFICIENT_FUNDS");
    expect(res.body.transaction).toMatchObject({ status: "FAILED", balanceAfter: null });

    const again = await transfer(alice, bob.email, "100.01", { key });
    expect(again.status).toBe(422);
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(again.body.transaction.reference).toBe(res.body.transaction.reference);

    expect(await balanceOf(alice)).toBe("100.00");
    expect(await balanceOf(bob)).toBe("0.00");
  });

  it("can send the exact full balance", async () => {
    const { alice, bob } = await aliceAndBob();
    expect((await transfer(alice, bob.email, "100.00")).status).toBe(201);
    expect(await balanceOf(alice)).toBe("0.00");
  });
});

describe("transfer idempotency", () => {
  it("replays a repeated key and rejects reuse for a different transfer", async () => {
    const { alice, bob } = await aliceAndBob();
    const key = randomUUID();

    const first = await transfer(alice, bob.email, "10.00", { key });
    const again = await transfer(alice, bob.email, "10.00", { key });
    const different = await transfer(alice, bob.email, "11.00", { key });

    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(different.status).toBe(422);
    expect(await balanceOf(bob)).toBe("10.00");
  });

  it("transfers only ONCE when 10 identical requests arrive at the same time", async () => {
    const { alice, bob } = await aliceAndBob();
    const key = randomUUID();

    const results = await Promise.all(Array.from({ length: 10 }, () => transfer(alice, bob.email, "5.00", { key })));

    // Every response is a success or a "busy, retry" — never an error, never a second transfer.
    expect(results.every((r) => [201, 429].includes(r.status))).toBe(true);
    expect(await prisma.transaction.count({ where: { idempotencyKey: key } })).toBe(1);
    expect(await balanceOf(bob)).toBe("5.00");
  });
});

describe("transfer concurrency", () => {
  it("never overspends: 10 x RM30 at once from RM100 -> exactly 3 succeed", async () => {
    const { alice, bob } = await aliceAndBob();

    // Run in two waves of 5 so the PIN check (max 5 at once) never answers 429.
    const results = [];
    for (let wave = 0; wave < 2; wave++) {
      results.push(...(await Promise.all(Array.from({ length: 5 }, () => transfer(alice, bob.email, "30.00")))));
    }

    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
    expect(results.filter((r) => r.status === 422)).toHaveLength(7);
    expect(await balanceOf(alice)).toBe("10.00");
    expect(await balanceOf(bob)).toBe("90.00");
  });

  it("does not deadlock when two users send to each other at the same time", async () => {
    const { alice, bob } = await aliceAndBob();
    expect((await topUp(bob, "100.00")).status).toBe(201);

    // 5 Alice->Bob and 5 Bob->Alice, all at once (5 per user = within the PIN limit).
    const results = await Promise.all([
      ...Array.from({ length: 5 }, () => transfer(alice, bob.email, "1.00")),
      ...Array.from({ length: 5 }, () => transfer(bob, alice.email, "1.00")),
    ]);

    expect(results.map((r) => r.status)).toEqual(Array(10).fill(201)); // a deadlock would show as 500
    expect(await balanceOf(alice)).toBe("100.00");
    expect(await balanceOf(bob)).toBe("100.00");
  });

  it("handles top-ups and transfers on the same wallet at the same time", async () => {
    const { alice, bob } = await aliceAndBob();

    const results = await Promise.all([
      ...Array.from({ length: 5 }, () => topUp(alice, "10.00")),
      ...Array.from({ length: 5 }, () => transfer(alice, bob.email, "1.00")),
    ]);

    expect(results.map((r) => r.status)).toEqual(Array(10).fill(201));
    expect(await balanceOf(alice)).toBe("145.00"); // 100 + 50 - 5
  });
});
