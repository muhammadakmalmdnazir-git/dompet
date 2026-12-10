import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { prisma } from "../src/db.js";
import { api, auth, balanceOf, createUser, expectBooksBalanced, resetDb, topUp } from "./helpers.js";

beforeEach(resetDb);
afterEach(expectBooksBalanced); // after EVERY test: no money created or lost
afterAll(() => prisma.$disconnect());

describe("POST /wallet/topup", () => {
  it("credits the wallet and records a SUCCESS transaction with a ledger entry", async () => {
    const alice = await createUser({ pin: null });
    const res = await topUp(alice, "50");

    expect(res.status).toBe(201);
    expect(res.body.transaction).toMatchObject({
      type: "TOPUP",
      status: "SUCCESS",
      direction: "CREDIT",
      amount: "50.00",
      balanceAfter: "50.00",
      counterparty: null,
    });
    expect(res.body.transaction.reference).toMatch(/^DMP-\d{8}-[2-9A-HJ-NP-Z]{8}$/);
    expect(await balanceOf(alice)).toBe("50.00");
  });

  it.each([
    ["below RM1", "0.99"],
    ["above RM5000", "5000.01"],
    ["3 decimals", "10.123"],
    ["negative", "-5"],
    ["a float artefact", 0.1 + 0.2],
    ["not a number", "abc"],
  ])("rejects an amount %s (400)", async (_label, amount) => {
    const alice = await createUser({ pin: null });
    const res = await api()
      .post("/wallet/topup")
      .set(auth(alice.token))
      .set("Idempotency-Key", randomUUID())
      .send({ amount });
    expect(res.status).toBe(400);
  });

  it("requires an Idempotency-Key header (400)", async () => {
    const alice = await createUser({ pin: null });
    const res = await api().post("/wallet/topup").set(auth(alice.token)).send({ amount: "10" });
    expect(res.status).toBe(400);
    expect(res.body.details[0].field).toBe("Idempotency-Key");
  });

  it("records a declined payment as FAILED without moving money (402)", async () => {
    const alice = await createUser({ pin: null });
    const res = await topUp(alice, "13.13"); // the fake gateway's "always decline" amount

    expect(res.status).toBe(402);
    expect(res.body.transaction).toMatchObject({ status: "FAILED", balanceAfter: null });
    expect(await balanceOf(alice)).toBe("0.00");
  });
});

describe("top-up idempotency", () => {
  it("returns the original result for a repeated key, without charging twice", async () => {
    const alice = await createUser({ pin: null });
    const key = randomUUID();

    const first = await topUp(alice, "50", key);
    const again = await topUp(alice, "50", key);

    expect(again.status).toBe(201);
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(again.body).toEqual(first.body);
    expect(await balanceOf(alice)).toBe("50.00");
  });

  it("rejects the same key with a different amount (422)", async () => {
    const alice = await createUser({ pin: null });
    const key = randomUUID();
    await topUp(alice, "50", key);
    expect((await topUp(alice, "60", key)).status).toBe(422);
  });

  it("lets two users use the same key independently", async () => {
    const alice = await createUser({ pin: null });
    const bob = await createUser({ pin: null });
    const key = randomUUID();
    expect((await topUp(alice, "10", key)).status).toBe(201);
    expect((await topUp(bob, "20", key)).status).toBe(201);
  });

  it("tops up only ONCE when 10 identical requests arrive at the same time", async () => {
    const alice = await createUser({ pin: null });
    const key = randomUUID();

    const results = await Promise.all(Array.from({ length: 10 }, () => topUp(alice, "100", key)));

    expect(results.filter((r) => r.status === 201 && !r.headers["idempotent-replayed"])).toHaveLength(1);
    expect(results.every((r) => [201, 409].includes(r.status))).toBe(true); // 409 = still in progress
    expect(await balanceOf(alice)).toBe("100.00");
  });

  it("applies all 10 different top-ups sent at the same time (no lost updates)", async () => {
    const alice = await createUser({ pin: null });
    const results = await Promise.all(Array.from({ length: 10 }, () => topUp(alice, "10")));

    expect(results.map((r) => r.status)).toEqual(Array(10).fill(201));
    expect(await balanceOf(alice)).toBe("100.00");
  });
});
