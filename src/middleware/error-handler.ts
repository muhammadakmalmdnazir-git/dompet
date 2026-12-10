import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { HttpError } from "../lib/http-error.js";

// 404 — runs when no route matched. Register after all routes.
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} not found` });
}

// Central error handler — Express recognises it by its 4 parameters. Register LAST.
// Express 5 forwards errors thrown in async handlers here automatically.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  // Our own "expected" errors: 401, 403, 404, 409...
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...(err.code && { code: err.code }) });
    return;
  }

  // Invalid input: thrown by schema.parse(...) in a route.
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: "Validation failed",
      details: err.issues.map((issue) => ({
        field: issue.path.join(".") || "(body)",
        message: issue.message,
      })),
    });
    return;
  }

  // Malformed JSON body: express.json() throws a SyntaxError with status 400.
  if (err instanceof SyntaxError && "status" in err && err.status === 400) {
    res.status(400).json({ error: "Request body is not valid JSON" });
    return;
  }

  // Everything else is unexpected: log the details on the server, tell the client nothing internal.
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}