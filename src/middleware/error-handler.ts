import type { NextFunction, Request, Response } from "express";

// 404 — runs when no route matched. Register after all routes.
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} not found` });
}

// Central error handler — Express recognises it by its 4 parameters. Register LAST.
// Express 5 forwards errors thrown in async handlers here automatically.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  // Malformed JSON body: express.json() throws a SyntaxError with status 400.
  if (err instanceof SyntaxError && "status" in err && err.status === 400) {
    res.status(400).json({ error: "Request body is not valid JSON" });
    return;
  }

  // Everything else is unexpected: log the details on the server, tell the client nothing internal.
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}
