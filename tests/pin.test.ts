import { afterAll, beforeEach, describe, expect, it } from "@jest/globals";
import { prisma } from "../src/db.js";
import { api, auth, createUser, resetDb, topUp, transfer } from "./helpers.js";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("POST /auth/pin", () => {
  it.each(["000000", "123456", "654321", "12345", "abcdef"])("rejects weak or malformed PIN %s (400)", async (pin) => {
    const user = await createUser({ pin: null });
    const res = await api().post("/auth/pin").set(auth(user.token)).send({ pin, password: user.password });
    expect(res.status).toBe(400);
  });

  it("requires the account password (403)", async () => {
    const user = await createUser({ pin: null });
    const res = await api().post("/auth/pin").set(auth(user.token)).send({ pin: "481920", password: "wrong-pass1" });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("PASSWORD_INCORRECT");
  });

  it("is required before the first transfer", async () => {
    const alice = await createUser({ pin: null });
    const bob = await createUser();
    const res = await transfer(alice, bob.email, "1.00", { pin: "481920" });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("PIN_NOT_SET");
  });
});

describe("PIN lockout", () => {
  it("locks after 5 wrong PINs, even for the right PIN, until the PIN is reset", async () => {
    const alice = await createUser();
    const bob = await createUser();
    await topUp(alice, "100.00");

    for (let i = 1; i <= 4; i++) {
      const res = await transfer(alice, bob.email, "1.00", { pin: "111112" });
      expect(res.status).toBe(403);
      expect(res.body.error).toContain(`${5 - i} attempt`);
    }
    const fifth = await transfer(alice, bob.email, "1.00", { pin: "111112" });
    expect(fifth.status).toBe(423);
    expect(fifth.body.code).toBe("PIN_LOCKED");

    expect((await transfer(alice, bob.email, "1.00")).status).toBe(423); // correct PIN, still locked

    // Setting the PIN again (needs the password) clears the lock.
    await api().post("/auth/pin").set(auth(alice.token)).send({ pin: alice.pin, password: alice.password });
    expect((await transfer(alice, bob.email, "1.00")).status).toBe(201);
  });

  it("a correct PIN resets the wrong-PIN counter", async () => {
    const alice = await createUser();
    const bob = await createUser();
    await topUp(alice, "100.00");

    for (let i = 0; i < 4; i++) await transfer(alice, bob.email, "1.00", { pin: "111112" });
    expect((await transfer(alice, bob.email, "1.00")).status).toBe(201); // 5th attempt is correct
    const res = await transfer(alice, bob.email, "1.00", { pin: "111112" });
    expect(res.body.error).toContain("4 attempts left"); // counter started again
  });

  it("checks at most 5 guesses even when 20 are sent at the same time", async () => {
    const alice = await createUser();
    const bob = await createUser();

    const results = await Promise.all(
      Array.from({ length: 20 }, () => transfer(alice, bob.email, "1.00", { pin: "999990" })),
    );

    const statuses = results.map((r) => r.status);
    expect(statuses.every((s) => [403, 423, 429].includes(s))).toBe(true); // never a 201 or a 500
    expect(await prisma.auditLog.count({ where: { action: "auth.pin_failed" } })).toBeLessThanOrEqual(5);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: alice.id } });
    expect(user.pinLockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });
});
