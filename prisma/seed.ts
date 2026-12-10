// Seed: fills an EMPTY (or already-seeded) database with demo data.
//   npm run db:seed      — run it on its own
//   npm run db:reset     — wipe the dev DB, migrate, then seed
//
// Rules this script follows:
//  1. Money only moves through the real services (topUp, transfer), so the ledger, the SYSTEM
//     wallet and "all balances add up to 0.00" stay correct. Never set `balance` directly.
//  2. It's safe to run again: users are upserted, and every money operation uses a FIXED
//     idempotency key, so a second run replays instead of adding money twice.
//  3. No secrets in code: the password and PIN come from .env (SEED_PASSWORD, SEED_PIN).
import "dotenv/config";
import { z } from "zod";
import { prisma } from "../src/db.js";
import { hashRequest } from "../src/lib/idempotency.js";
import { hashSecret } from "../src/lib/password.js";
import { transfer } from "../src/modules/wallet/transfer.service.js";
import { topUp } from "../src/modules/wallet/wallet.service.js";

const seedEnv = z
  .object({
    SEED_PASSWORD: z.string().min(8, "SEED_PASSWORD must be at least 8 characters"),
    SEED_PIN: z.string().regex(/^\d{6}$/, "SEED_PIN must be exactly 6 digits"),
  })
  .parse(process.env);

const people = [
  { key: "admin", name: "Dompet Admin", email: "admin@dompet.test", phone: "+60101000001", role: "ADMIN", topUp: null },
  { key: "alice", name: "Alice Tan", email: "alice@dompet.test", phone: "+60121000002", role: "USER", topUp: "500.00" },
  { key: "bob", name: "Bob Kumar", email: "bob@dompet.test", phone: "+60171000003", role: "USER", topUp: "300.00" },
  { key: "carol", name: "Carol Lim", email: "carol@dompet.test", phone: "+60191000004", role: "USER", topUp: "150.00" },
] as const;

async function main(): Promise<void> {
  // Hash once and reuse: bcrypt is slow on purpose.
  const [passwordHash, pinHash] = await Promise.all([hashSecret(seedEnv.SEED_PASSWORD), hashSecret(seedEnv.SEED_PIN)]);
  const ids: Record<string, string> = {};

  for (const p of people) {
    // upsert = "create if missing, otherwise leave as is" (update: {} changes nothing).
    const user = await prisma.user.upsert({
      where: { email: p.email },
      update: {},
      create: {
        name: p.name,
        email: p.email,
        phone: p.phone,
        role: p.role,
        passwordHash,
        pinHash,
        wallet: { create: {} },
      },
      select: { id: true },
    });
    ids[p.key] = user.id;
    console.log(`👤 ${p.role.padEnd(5)} ${p.email}`);
  }

  for (const p of people) {
    if (!p.topUp) continue;
    const result = await topUp({
      userId: ids[p.key]!,
      amount: p.topUp,
      paymentMethod: "FPX",
      idempotencyKey: `seed-topup-${p.key}`,
      requestHash: hashRequest({ type: "TOPUP", amount: p.topUp, paymentMethod: "FPX" }),
      ip: undefined,
    });
    console.log(`💰 top-up  ${p.key.padEnd(5)} RM${p.topUp}${result.replayed ? "  (already seeded, replayed)" : ""}`);
  }

  const t = await transfer({
    userId: ids.alice!,
    to: "bob@dompet.test",
    amount: "25.00",
    pin: seedEnv.SEED_PIN,
    description: "Nasi lemak 🍛",
    idempotencyKey: "seed-transfer-alice-bob-1",
    ip: undefined,
  });
  console.log(`💸 transfer alice -> bob RM25.00${t.replayed ? "  (already seeded, replayed)" : ""}`);

  console.log(`\n✅ Seed done. Log in with any email above and the password from SEED_PASSWORD.`);
}

main()
  .catch((err) => {
    console.error("❌ Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
