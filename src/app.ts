// Builds and configures the Express app, WITHOUT starting it.
// Keeping this separate from server.ts lets Supertest import the app in tests
// without opening a real port.

import express from "express";
import { prisma } from "./db.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";

export const app = express();

app.disable("x-powered-by"); // don't advertise "Express" to attackers
app.use(express.json({ limit: "100kb" })); // parse JSON bodies; reject huge ones

// Health check: is the API up AND can it reach the database?
app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "up" });
  } catch (err) {
    console.error("Health check: database unreachable", err);
    res.status(503).json({ status: "error", db: "down" }); // 503 = Service Unavailable
  }
});

// (Routers for auth, wallets, transfers are mounted here in later steps.)

app.use(notFoundHandler);
app.use(errorHandler);
