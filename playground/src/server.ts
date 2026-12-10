// Express server — entry point.
// Run: npm run dev   (restarts automatically when you save a file)

import express from "express";
import type { Request, Response, NextFunction } from "express";
import { todosRouter } from "./todos.js"; // ".js" even though the file is .ts — see Lesson 4 notes

const app = express();

// Middleware (runs on every request, in order)
app.use(express.json());
app.use((req: Request, _res: Response, next: NextFunction) => {
  console.log(`${new Date().toISOString()}  ${req.method} ${req.url}`);
  next();
});

// Routes
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});
app.use("/todos", todosRouter); // every route in todosRouter is now under /todos

// 404 — no route matched
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.url} not found` });
});

// Error handler — 4 parameters, registered last
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const PORT = Number(process.env.PORT ?? 3000);
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
