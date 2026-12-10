// Lesson 5 — REST CRUD for to-dos, now stored in PostgreSQL via Prisma.
// Compare with Lesson 4 (git history): the routes and validation are the same;
// only the data access lines changed from array operations to `await prisma.todo.*`.

import { Router } from "express";
import { prisma } from "./db.js";
import { Prisma } from "./generated/prisma/client.js";

export const todosRouter = Router();

function parseId(raw: string): number | null {
  const id = Number(raw);
  // Postgres INT max is 2147483647; a bigger number would make the query itself fail.
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

// Prisma throws error code P2025 when update/delete finds no matching row.
function isNotFound(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025";
}

// ─── LIST ── GET /todos   (optional filter: ?done=true or ?done=false) ───────
todosRouter.get("/", async (req, res) => {
  const { done } = req.query;
  const todos = await prisma.todo.findMany({
    // `where: undefined` = no filter. SQL: SELECT * FROM todos [WHERE done = $1] ORDER BY id
    where: done === "true" || done === "false" ? { done: done === "true" } : undefined,
    orderBy: { id: "asc" },
  });
  res.json(todos);
});

// ─── READ ONE ── GET /todos/:id ──────────────────────────────────────────────
todosRouter.get("/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(400).json({ error: "id must be a positive integer" });
    return;
  }
  // findUnique returns Todo | null — TypeScript forces us to handle null.
  const todo = await prisma.todo.findUnique({ where: { id } });
  if (!todo) {
    res.status(404).json({ error: `Todo ${id} not found` });
    return;
  }
  res.json(todo);
});

// ─── CREATE ── POST /todos   body: { "title": "Buy milk" } ───────────────────
todosRouter.post("/", async (req, res) => {
  const title: unknown = req.body?.title;
  if (typeof title !== "string" || title.trim() === "" || title.trim().length > 200) {
    res.status(400).json({ error: "title must be a non-empty string of at most 200 characters" });
    return;
  }
  // id, done, createdAt, updatedAt are filled in by the DB / Prisma defaults.
  const todo = await prisma.todo.create({ data: { title: title.trim() } });
  res.status(201).json(todo);
});

// ─── UPDATE (partial) ── PATCH /todos/:id   body: { "title"?: string, "done"?: boolean }
todosRouter.patch("/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(400).json({ error: "id must be a positive integer" });
    return;
  }

  const { title, done }: { title?: unknown; done?: unknown } = req.body ?? {};
  if (
    title !== undefined &&
    (typeof title !== "string" || title.trim() === "" || title.trim().length > 200)
  ) {
    res.status(400).json({ error: "title must be a non-empty string of at most 200 characters" });
    return;
  }
  if (done !== undefined && typeof done !== "boolean") {
    res.status(400).json({ error: "done must be true or false" });
    return;
  }

  try {
    // One query: UPDATE todos SET ... WHERE id = $1 RETURNING *
    // Fields set to `undefined` are left unchanged by Prisma.
    const todo = await prisma.todo.update({
      where: { id },
      data: {
        title: typeof title === "string" ? title.trim() : undefined,
        done: typeof done === "boolean" ? done : undefined,
      },
    });
    res.json(todo);
  } catch (err) {
    if (isNotFound(err)) {
      res.status(404).json({ error: `Todo ${id} not found` });
      return;
    }
    throw err; // anything else is a real error -> Express 5 sends it to the 500 handler
  }
});

// ─── DELETE ── DELETE /todos/:id ─────────────────────────────────────────────
todosRouter.delete("/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(400).json({ error: "id must be a positive integer" });
    return;
  }
  try {
    await prisma.todo.delete({ where: { id } });
    res.status(204).end();
  } catch (err) {
    if (isNotFound(err)) {
      res.status(404).json({ error: `Todo ${id} not found` });
      return;
    }
    throw err;
  }
});
