// Prisma CLI configuration (used by `prisma migrate`, `prisma generate`, `prisma studio`).
import "dotenv/config"; // loads .env into process.env
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"), // throws a clear error if DATABASE_URL is missing
  },
});
