// Lesson 3 — Express 5 basics.
// Run: npm run dev   (restarts automatically when you save a file)

import express from "express";
import type { Request, Response, NextFunction } from "express";

// 1. Create the app. `app` holds all your routes and middleware.
const app = express();

// 2. Middleware: functions that run on EVERY request, in order, before your routes.
//    express.json() reads a JSON request body and puts it in req.body.
app.use(express.json());

//    A tiny custom middleware: log every request. next() = "pass to the next handler".
app.use((req: Request, _res: Response, next: NextFunction) => {
  console.log(`${new Date().toISOString()}  ${req.method} ${req.url}`);
  next();
});

// 3. Routes: METHOD + PATH -> handler(req, res)
app.get("/health", (_req, res) => {
  res.json({ status: "ok" }); // sends JSON with status 200 (the default)
});

// Route parameter (:name) and query string (?greeting=...)
//   GET /hello/Akmal?greeting=Hi  ->  { "message": "Hi, Akmal!" }
app.get("/hello/:name", (req, res) => {
  const name = req.params.name;
  const greeting = typeof req.query.greeting === "string" ? req.query.greeting : "Hello";
  res.json({ message: `${greeting}, ${name}!` });
});

// Reading a JSON body. POST /echo  with body {"anything": 1}
app.post("/echo", (req, res) => {
  res.status(201).json({ youSent: req.body }); // set status explicitly, then send
});

// 4. Async handlers. In Express 5, if an async handler throws (or a promise rejects),
//    Express catches it and sends it to the error handler below automatically.
//    (In Express 4 the request would just hang forever.)
app.get("/boom", async () => {
  await new Promise((resolve) => setTimeout(resolve, 100)); // pretend DB call
  throw new Error("Something broke in an async handler");
});

// 5. 404 handler: runs if no route above matched. Must come AFTER all routes.
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.url} not found` });
});

// 6. Error handler: Express recognises it by its FOUR parameters (err first).
//    Must be registered LAST.
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" }); // never leak err details to clients
});

// 7. Start listening for HTTP requests.
const PORT = Number(process.env.PORT ?? 3000);
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
