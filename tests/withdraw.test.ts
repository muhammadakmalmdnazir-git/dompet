import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { prisma } from "../src/db.js";
import { api, auth, balanceOf, createUser, expectBooksBalanced, resetDb, topUp, transfer, withdraw, type TestUser } from "./helpers.js";

beforeEach(resetDb);
afterEach(expectBooksBalanced);
afterAll(() => prisma.$disconnect());

async function aliceWith100(): Promise<TestUser> {
  const alice = await createUser({ name: "Alice" });
  expect((await topUp(alice, "100.00")).status).toBe(201);
  return alice;
}

describe("POST /wallet/withdraw", () => {
  it("pays out to the bank and debits the wallet", async () => {
    const alice = await aliceWith100();
    const res = await withdraw(alice, "40.00", { bankCode: "CIMB", accountNumber: "8001-2345 6789" });

    expect(res.status).toBe(201);
    expect(res.body.transaction).toMatchObject({
      type: "WITHDRAW",
      status: "SUCCESS",
      direction: "DEBIT",
      amount: "40.00",
      balanceAfter: "60.00",
      description: "Withdrawal to CIMB Bank ****6789", // spaces/dashes stripped, number masked
      counterparty: null,
      relatedReference: null,
    });
    expect(await balanceOf(alice)).toBe("60.00");
    expect(await prisma.auditLog.count({ where: { action: "wallet.withdraw" } })).toBe(1);
  });

  it.each([
    ["an amount below RM10", { amount: "9.99" }],
    ["an amount above RM5000", { amount: "5000.01" }],
    ["an unknown bank", { bankAccount: { bankCode: "XYZ", accountNumber: "1234567890", accountName: "Alice" } }],
    ["a too-short account number", { bankAccount: { bankCode: "MBB", accountNumber: "1234", accountName: "Alice" } }],
    ["letters in the account number", { bankAccount: { bankCode: "MBB", accountNumber: "12345abcde", accountName: "Alice" } }],
    ["a missing PIN", { pin: undefined }],
  ])("rejects %s (400)", async (_label, override) => {
    const alice = await aliceWith100();
    const body = {
      amount: "50.00",
      pin: alice.pin,
      bankAccount: { bankCode: "MBB", accountNumber: "1234567890", accountName: "Alice" },
      ...override,
    };
    const res = await api().post("/wallet/withdraw").set(auth(alice.token)).set("Idempotency-Key", randomUUID()).send(body);
    expect(res.status).toBe(400);
  });

  it("needs the right PIN (403)", async () => {
    const alice = await aliceWith100();
    const res = await withdraw(alice, "10.00", { pin: "111112" });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("PIN_INCORRECT");
    expect(await balanceOf(alice)).toBe("100.00");
  });

  it("records insufficient funds as FAILED and moves nothing (422)", async () => {
    const alice = await aliceWith100();
    const key = randomUUID();

    const res = await withdraw(alice, "100.01", { key });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("INSUFFICIENT_FUNDS");
    expect(res.body.transaction).toMatchObject({ status: "FAILED", balanceAfter: null, relatedReference: null });

    const again = await withdraw(alice, "100.01", { key });
    expect(again.status).toBe(422);
    expect(again.body.code).toBe("INSUFFICIENT_FUNDS");
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(await balanceOf(alice)).toBe("100.00");
  });
});

describe("bank rejects the payout", () => {
  it("marks the withdrawal FAILED and refunds the money with a linked REFUND transaction", async () => {
    const alice = await aliceWith100();
    const key = randomUUID();

    const res = await withdraw(alice, "30.00", { key, accountNumber: "0000000000" }); // test trigger
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("PAYOUT_REJECTED");
    expect(res.body.transaction).toMatchObject({ type: "WITHDRAW", status: "FAILED", balanceAfter: "70.00" });
    expect(await balanceOf(alice)).toBe("100.00"); // money is back

    // The statement shows both lines: -30 withdrawal, then +30 refund, linked to each other.
    const history = await api().get("/wallet/transactions").set(auth(alice.token));
    const [refund, withdrawal] = history.body.data;
    expect(refund).toMatchObject({ type: "REFUND", status: "SUCCESS", direction: "CREDIT", amount: "30.00", balanceAfter: "100.00" });
    expect(refund.relatedReference).toBe(withdrawal.reference);
    expect(withdrawal.relatedReference).toBe(refund.reference);

    // Retrying the same key replays the rejection — it does not try the bank again.
    const again = await withdraw(alice, "30.00", { key, accountNumber: "0000000000" });
    expect(again.status).toBe(422);
    expect(again.body.code).toBe("PAYOUT_REJECTED");
    expect(await prisma.transaction.count({ where: { type: "REFUND" } })).toBe(1);
  });

  it("can filter history by type=WITHDRAW and type=REFUND", async () => {
    const alice = await aliceWith100();
    await withdraw(alice, "10.00");
    await withdraw(alice, "20.00", { accountNumber: "0000000000" });

    const w = await api().get("/wallet/transactions?type=WITHDRAW").set(auth(alice.token));
    const r = await api().get("/wallet/transactions?type=REFUND").set(auth(alice.token));
    expect(w.body.pagination.total).toBe(2);
    expect(r.body.pagination.total).toBe(1);
  });
});

describe("withdrawal idempotency and concurrency", () => {
  it("replays a repeated key and rejects reuse for a different withdrawal", async () => {
    const alice = await aliceWith100();
    const key = randomUUID();

    const first = await withdraw(alice, "25.00", { key });
    const again = await withdraw(alice, "25.00", { key });
    const different = await withdraw(alice, "26.00", { key });

    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(different.status).toBe(422);
    expect(await balanceOf(alice)).toBe("75.00");
  });

  it("withdraws only ONCE when 5 identical requests arrive at the same time", async () => {
    const alice = await aliceWith100();
    const key = randomUUID();

    const results = await Promise.all(Array.from({ length: 5 }, () => withdraw(alice, "20.00", { key })));

    expect(results.every((r) => [201, 409].includes(r.status))).toBe(true); // 409 = first one still at the bank
    expect(await prisma.transaction.count({ where: { idempotencyKey: key } })).toBe(1);
    expect(await balanceOf(alice)).toBe("80.00");
  });

  it("never overspends when withdrawals and transfers race for the same RM100", async () => {
    const alice = await aliceWith100();
    const bob = await createUser({ name: "Bob" });

    // 3 withdrawals + 2 transfers of RM30, all at once (5 = within the PIN check limit).
    const results = await Promise.all([
      ...Array.from({ length: 3 }, () => withdraw(alice, "30.00")),
      ...Array.from({ length: 2 }, () => transfer(alice, bob.email, "30.00")),
    ]);

    expect(results.filter((r) => r.status === 201)).toHaveLength(3); // 3 x 30 = 90 <= 100
    expect(results.filter((r) => r.status === 422)).toHaveLength(2);
    expect(await balanceOf(alice)).toBe("10.00");
  });
});
