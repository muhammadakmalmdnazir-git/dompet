// Lesson 4 — REST CRUD for to-dos, stored in memory (an array).
// In Lesson 5 we replace the array with PostgreSQL via Prisma; the routes stay almost the same.

import { Router } from "express";

interface Todo {
  id: number;
  title: string;
  done: boolean;
  createdAt: Date;
}

// The "database": lives in memory, so it resets every time the server restarts.
const todos: Todo[] = [];
let nextId = 1;

// A Router is a mini-app: a group of related routes we can mount under a prefix.
// In server.ts we mount it at "/todos", so "/" here means "/todos".
export const todosRouter = Router();

// Helper: turn the ":id" URL param (always a string) into a positive integer, or null.
function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// ─── LIST ── GET /todos   (optional filter: ?done=true or ?done=false) ───────
todosRouter.get("/", (req, res) => {
  const { done } = req.query;
  if (done === "true" || done === "false") {
    res.json(todos.filter((t) => t.done === (done === "true")));
    return;
  }
  res.json(todos);
});

// ─── READ ONE ── GET /todos/:id ──────────────────────────────────────────────
todosRouter.get("/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(400).json({ error: "id must be a positive integer" });
    return;
  }
  const todo = todos.find((t) => t.id === id);
  if (!todo) {
    res.status(404).json({ error: `Todo ${id} not found` });
    return;
  }
  res.json(todo);
});

// ─── CREATE ── POST /todos   body: { "title": "Buy milk" } ───────────────────
todosRouter.post("/", (req, res) => {
  // Never trust the client: req.body could be anything (or missing).
  const title: unknown = req.body?.title;
  if (typeof title !== "string" || title.trim() === "") {
    res.status(400).json({ error: "title is required and must be a non-empty string" });
    return;
  }
  const todo: Todo = { id: nextId++, title: title.trim(), done: false, createdAt: new Date() };
  todos.push(todo);
  res.status(201).json(todo);
});

// ─── UPDATE (partial) ── PATCH /todos/:id   body: { "title"?: string, "done"?: boolean }
todosRouter.patch("/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(400).json({ error: "id must be a positive integer" });
    return;
  }
  const todo = todos.find((t) => t.id === id);
  if (!todo) {
    res.status(404).json({ error: `Todo ${id} not found` });
    return;
  }

  const { title, done }: { title?: unknown; done?: unknown } = req.body ?? {};
  if (title !== undefined && (typeof title !== "string" || title.trim() === "")) {
    res.status(400).json({ error: "title must be a non-empty string" });
    return;
  }
  if (done !== undefined && typeof done !== "boolean") {
    res.status(400).json({ error: "done must be true or false" });
    return;
  }

  // Validate EVERYTHING first, then change data — so a bad request changes nothing.
  if (title !== undefined) todo.title = title.trim();
  if (done !== undefined) todo.done = done;
  res.json(todo);
});

// ─── DELETE ── DELETE /todos/:id ─────────────────────────────────────────────
todosRouter.delete("/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(400).json({ error: "id must be a positive integer" });
    return;
  }
  const index = todos.findIndex((t) => t.id === id);
  if (index === -1) {
    res.status(404).json({ error: `Todo ${id} not found` });
    return;
  }
  todos.splice(index, 1); // remove 1 item at that position
  res.status(204).end(); // 204 = success, no body
});
