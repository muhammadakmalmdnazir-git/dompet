import { afterAll, beforeEach, describe, expect, it } from "@jest/globals";
import { prisma } from "../src/db.js";
import { api, auth, createUser, resetDb, topUp, transfer } from "./helpers.js";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("GET /wallet/transactions", () => {
  it("paginates newest first", async () => {
    const alice = await createUser({ pin: null });
    for (const amount of ["1.00", "2.00", "3.00", "4.00", "5.00"]) await topUp(alice, amount);

    const page1 = await api().get("/wallet/transactions?limit=2&page=1").set(auth(alice.token));
    const page3 = await api().get("/wallet/transactions?limit=2&page=3").set(auth(alice.token));

    expect(page1.body.pagination).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });
    expect(page1.body.data.map((t: { amount: string }) => t.amount)).toEqual(["5.00", "4.00"]);
    expect(page3.body.data.map((t: { amount: string }) => t.amount)).toEqual(["1.00"]);
  });

  it("filters by type and date range", async () => {
    const alice = await createUser();
    const bob = await createUser();
    await topUp(alice, "50.00");
    await transfer(alice, bob.email, "10.00");

    const transfers = await api().get("/wallet/transactions?type=TRANSFER").set(auth(alice.token));
    expect(transfers.body.data).toHaveLength(1);
    expect(transfers.body.data[0].type).toBe("TRANSFER");

    const past = await api().get("/wallet/transactions?from=2020-01-01&to=2020-12-31").set(auth(alice.token));
    expect(past.body.pagination.total).toBe(0);
  });

  it("rejects bad query parameters (400)", async () => {
    const alice = await createUser({ pin: null });
    for (const q of ["limit=500", "page=0", "type=FOO", "from=2026-12-31&to=2026-12-01", "from=yesterday"]) {
      const res = await api().get(`/wallet/transactions?${q}`).set(auth(alice.token));
      expect(res.status).toBe(400);
    }
  });

  it("shows a user ONLY their own transactions", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const carol = await createUser();
    await topUp(alice, "50.00");
    await transfer(alice, bob.email, "10.00");

    const bobs = await api().get("/wallet/transactions").set(auth(bob.token));
    expect(bobs.body.data).toHaveLength(1); // only the transfer he received, not Alice's top-up
    expect(bobs.body.data[0]).toMatchObject({ direction: "CREDIT", counterparty: { name: alice.name } });

    const carols = await api().get("/wallet/transactions").set(auth(carol.token));
    expect(carols.body.pagination.total).toBe(0);
  });
});

describe("GET /wallet/transactions/:reference", () => {
  it("returns a receipt to the people involved, and 404 to everyone else", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const carol = await createUser();
    await topUp(alice, "50.00");
    const ref = (await transfer(alice, bob.email, "10.00")).body.transaction.reference;

    expect((await api().get(`/wallet/transactions/${ref}`).set(auth(alice.token))).status).toBe(200);
    expect((await api().get(`/wallet/transactions/${ref}`).set(auth(bob.token))).status).toBe(200);
    expect((await api().get(`/wallet/transactions/${ref}`).set(auth(carol.token))).status).toBe(404);
  });

  it("rejects a malformed reference (400)", async () => {
    const alice = await createUser({ pin: null });
    expect((await api().get("/wallet/transactions/hello").set(auth(alice.token))).status).toBe(400);
  });
});
