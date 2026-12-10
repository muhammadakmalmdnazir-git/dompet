// One shared Prisma client for the whole app.
import "dotenv/config"; // load .env into process.env before we read DATABASE_URL
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
}

// The adapter is the actual Postgres driver (node-postgres, "pg"), with a connection pool.
const adapter = new PrismaPg({ connectionString });

// Create ONE client and reuse it. Each client owns a pool of DB connections;
// creating one per request would quickly exhaust the database's connection limit.
export const prisma = new PrismaClient({ adapter });
