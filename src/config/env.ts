// Loads .env and validates it ONCE at startup.
// If anything is missing or wrong, the app refuses to start with a clear message,
// instead of crashing later in the middle of a request ("fail fast").

import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  TEST_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
  JWT_SECRET: z
    .string()
    .min(32, "JWT_SECRET must be at least 32 characters (generate one: openssl rand -hex 32)")
    .refine((s) => !s.startsWith("change-me"), "JWT_SECRET still has the placeholder value from .env.example"),
  // "true" when the API runs behind a reverse proxy (nginx in Docker), so req.ip is the
  // real client's IP (from X-Forwarded-For) instead of the proxy's. Leave unset otherwise:
  // trusting that header without a proxy would let clients fake their IP in the audit log.
  TRUST_PROXY: z.stringbool().default(false),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables (check your .env):");
  for (const issue of parsed.error.issues) {
    console.error(`   ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

// Typed and validated: env.PORT is a number, env.DATABASE_URL is a string, etc.
export const env = parsed.data;