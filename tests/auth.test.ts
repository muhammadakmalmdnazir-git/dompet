import { afterAll, beforeEach, describe, expect, it } from "@jest/globals";
import { prisma } from "../src/db.js";
import { api, auth, createUser, resetDb } from "./helpers.js";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const valid = { name: "Alice", email: "alice@example.com", phone: "012-345 6789", password: "secret123" };

describe("POST /auth/register", () => {
  it("creates the user and a 0.00 MYR wallet, normalising email and phone", async () => {
    const res = await api().post("/auth/register").send({ ...valid, email: "  Alice@Example.COM " });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: "alice@example.com", phone: "+60123456789", role: "USER" });
    expect(res.body.wallet).toMatchObject({ balance: "0.00", currency: "MYR" });
    expect(JSON.stringify(res.body)).not.toMatch(/hash/i); // never leak password/PIN hashes
  });

  it("rejects a phone that is already used, even written differently (409)", async () => {
    await api().post("/auth/register").send(valid);
    const res = await api()
      .post("/auth/register")
      .send({ ...valid, email: "other@example.com", phone: "+60 12-345 6789" });
    expect(res.status).toBe(409);
  });

  it("reports every invalid field at once (400)", async () => {
    const res = await api()
      .post("/auth/register")
      .send({ name: "X", email: "nope", phone: "0151234567", password: "short" });

    expect(res.status).toBe(400);
    const fields = res.body.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["name", "email", "phone", "password"]));
  });

  it("writes an auth.register audit log", async () => {
    await api().post("/auth/register").send(valid);
    expect(await prisma.auditLog.count({ where: { action: "auth.register" } })).toBe(1);
  });
});

describe("POST /auth/login", () => {
  it("returns a bearer token", async () => {
    await api().post("/auth/register").send(valid);
    const res = await api().post("/auth/login").send({ email: "ALICE@example.com", password: "secret123" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ tokenType: "Bearer", expiresIn: 3600 });
    expect(res.body.accessToken).toEqual(expect.any(String));
  });

  it("gives the SAME error for an unknown email and a wrong password", async () => {
    await api().post("/auth/register").send(valid);
    const unknown = await api().post("/auth/login").send({ email: "nobody@example.com", password: "secret123" });
    const wrong = await api().post("/auth/login").send({ email: valid.email, password: "wrong-pass1" });

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body); // attackers can't tell which emails exist

    const reasons = await prisma.auditLog.findMany({ where: { action: "auth.login_failed" }, select: { details: true } });
    expect(reasons.map((r) => (r.details as { reason: string }).reason).sort()).toEqual(["unknown_email", "wrong_password"]);
  });

  it("blocks frozen accounts (403), but only after the password is correct", async () => {
    const user = await createUser({ pin: null });
    await prisma.user.update({ where: { id: user.id }, data: { status: "FROZEN" } });

    const right = await api().post("/auth/login").send({ email: user.email, password: user.password });
    const wrong = await api().post("/auth/login").send({ email: user.email, password: "wrong-pass1" });

    expect(right.status).toBe(403);
    expect(wrong.status).toBe(401); // a stranger can't find out the account is frozen
  });
});

describe("protected routes", () => {
  it("GET /auth/me returns the current user", async () => {
    const user = await createUser({ pin: null });
    const res = await api().get("/auth/me").set(auth(user.token));

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: user.id, email: user.email, hasPin: false });
  });

  it.each([
    ["no header", {}],
    ["a garbage token", { Authorization: "Bearer not.a.jwt" }],
    ["a non-Bearer header", { Authorization: "Basic abc" }],
  ])("rejects %s with 401", async (_label, headers) => {
    const res = await api().get("/wallet").set(headers);
    expect(res.status).toBe(401);
  });

  it("blocks a user frozen AFTER logging in, immediately (403)", async () => {
    const user = await createUser({ pin: null });
    expect((await api().get("/wallet").set(auth(user.token))).status).toBe(200);

    await prisma.user.update({ where: { id: user.id }, data: { status: "FROZEN" } });
    expect((await api().get("/wallet").set(auth(user.token))).status).toBe(403); // same, still-valid token
  });

  it("only lets admins read audit logs", async () => {
    const user = await createUser({ pin: null });
    expect((await api().get("/admin/audit-logs").set(auth(user.token))).status).toBe(403);

    await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
    const res = await api().get("/admin/audit-logs").set(auth(user.token));
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0); // now paginated: { data, pagination }
  });
});
