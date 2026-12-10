// Lesson 6a — REST CRUD for to-dos, validated with Zod.
// Compare with Lesson 5 (git history): every hand-written `typeof` check is now a schema.

import { Router } from "express";
import type { Response } from "express";
import { z } from "zod";
import { prisma } from "./db.js";
import { Prisma } from "./generated/prisma/client.js";

export const todosRouter = Router();

// ─── Schemas: describe what valid input looks like ───────────────────────────

// URL params are always strings. z.coerce.number() converts "5" -> 5 first, then checks it.
const idParamSchema = z.object({
  id: z.coerce.number().int().positive().max(2147483647), // Postgres INT max
});

// ?done=true / ?done=false (optional). transform() turns the string into a real boolean.
const listQuerySchema = z.object({
  done: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
});

// .trim() runs BEFORE .min()/.max(), so "   " becomes "" and fails min(1).
const titleSchema = z.string().trim().min(1, "title must not be empty").max(200);

const createTodoSchema = z.object({
  title: titleSchema,
});

const updateTodoSchema = z
  .object({
    title: titleSchema.optional(),
    done: z.boolean().optional(),
  })
  .refine((data) => data.title !== undefined || data.done !== undefined, {
    message: "send at least one of: title, done",
  });

// z.infer turns a schema into a TypeScript type, so the type and the validation can never drift apart.
type UpdateTodoInput = z.infer<typeof updateTodoSchema>; // { title?: string; done?: boolean }

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Turn Zod's error into a clean, client-friendly 400 response.
function sendValidationError(res: Response, error: z.ZodError): void {
  res.status(400).json({
    error: "Validation failed",
    details: error.issues.map((issue) => ({
      field: issue.path.join(".") || "(body)",
      message: issue.message,
    })),
  });
}

function isNotFound(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025";
}

// ─── LIST ── GET /todos?done=true|false ──────────────────────────────────────
todosRouter.get("/", async (req, res) => {
  const query = listQuerySchema.safeParse(req.query);
  if (!query.success) return sendValidationError(res, query.error);

  const todos = await prisma.todo.findMany({
    where: query.data.done === undefined ? undefined : { done: query.data.done },
    orderBy: { id: "asc" },
  });
  res.json(todos);
});

// ─── READ ONE ── GET /todos/:id ──────────────────────────────────────────────
todosRouter.get("/:id", async (req, res) => {
  const params = idParamSchema.safeParse(req.params);
  if (!params.success) return sendValidationError(res, params.error);
  const { id } = params.data; // id is now a number, guaranteed valid

  const todo = await prisma.todo.findUnique({ where: { id } });
  if (!todo) {
    res.status(404).json({ error: `Todo ${id} not found` });
    return;
  }
  res.json(todo);
});

// ─── CREATE ── POST /todos   body: { "title": "Buy milk" } ───────────────────
todosRouter.post("/", async (req, res) => {
  const body = createTodoSchema.safeParse(req.body);
  if (!body.success) return sendValidationError(res, body.error);

  // body.data contains ONLY the fields in the schema — extra fields like "id" or "done" are stripped.
  const todo = await prisma.todo.create({ data: body.data });
  res.status(201).json(todo);
});

// ─── UPDATE (partial) ── PATCH /todos/:id   body: { "title"?: string, "done"?: boolean }
todosRouter.patch("/:id", async (req, res) => {
  const params = idParamSchema.safeParse(req.params);
  if (!params.success) return sendValidationError(res, params.error);
  const body = updateTodoSchema.safeParse(req.body);
  if (!body.success) return sendValidationError(res, body.error);

  const data: UpdateTodoInput = body.data;
  try {
    const todo = await prisma.todo.update({ where: { id: params.data.id }, data });
    res.json(todo);
  } catch (err) {
    if (isNotFound(err)) {
      res.status(404).json({ error: `Todo ${params.data.id} not found` });
      return;
    }
    throw err;
  }
});

// ─── DELETE ── DELETE /todos/:id ─────────────────────────────────────────────
todosRouter.delete("/:id", async (req, res) => {
  const params = idParamSchema.safeParse(req.params);
  if (!params.success) return sendValidationError(res, params.error);

  try {
    await prisma.todo.delete({ where: { id: params.data.id } });
    res.status(204).end();
  } catch (err) {
    if (isNotFound(err)) {
      res.status(404).json({ error: `Todo ${params.data.id} not found` });
      return;
    }
    throw err;
  }
});
