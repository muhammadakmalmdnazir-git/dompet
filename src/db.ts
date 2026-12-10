// One shared Prisma client for the whole app (each client owns a connection pool).
import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "./config/env.js";
import { PrismaClient } from "./generated/prisma/client.js";

const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });

export const prisma = new PrismaClient({ adapter });
