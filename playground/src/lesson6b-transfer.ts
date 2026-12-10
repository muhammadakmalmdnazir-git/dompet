// Lesson 6b — Transactions and row locking: why Dompet needs them.
// Run: npm run lesson6b
//
// Scenario: Alice has 100.00. We fire 10 transfers of 30.00 to Bob AT THE SAME TIME.
// Correct outcome: only 3 can succeed (3 x 30 = 90). Alice 10.00, Bob 90.00, total still 100.00.

import { prisma } from "./db.js";
import { Prisma } from "./generated/prisma/client.js";

const Decimal = Prisma.Decimal; // exact decimal arithmetic (never use JS numbers for money)

// Simulates real-world latency between "read" and "write" (network, other logic).
// It doesn't CAUSE the bug — it just makes the race window wide enough to see every time.
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function resetAccounts() {
  await prisma.account.deleteMany();
  const alice = await prisma.account.create({ data: { name: "Alice", balance: "100.00" } });
  const bob = await prisma.account.create({ data: { name: "Bob", balance: "0.00" } });
  return { aliceId: alice.id, bobId: bob.id };
}

// ─── ❌ UNSAFE: read -> check -> write, no transaction, no lock ─────────────
async function unsafeTransfer(fromId: number, toId: number, amount: string) {
  const from = await prisma.account.findUniqueOrThrow({ where: { id: fromId } });
  const to = await prisma.account.findUniqueOrThrow({ where: { id: toId } });

  if (from.balance.lessThan(amount)) throw new Error("Insufficient funds");
  await sleep(50);

  // Writes a value computed from a balance that may be stale by now.
  await prisma.account.update({ where: { id: fromId }, data: { balance: from.balance.minus(amount) } });
  await prisma.account.update({ where: { id: toId }, data: { balance: to.balance.plus(amount) } });
}

// ─── ✅ SAFE: transaction + SELECT ... FOR UPDATE ───────────────────────────
async function safeTransfer(fromId: number, toId: number, amount: string) {
  // Everything inside runs on ONE connection, inside BEGIN ... COMMIT.
  // If the function throws, Prisma runs ROLLBACK: nothing inside is saved.
  await prisma.$transaction(async (tx) => {
    // 1. Lock BOTH rows. Any other transaction that tries to lock them WAITS here
    //    until we COMMIT or ROLLBACK. Lock in a fixed order (by id) to avoid deadlocks.
    const ids = [fromId, toId].sort((a, b) => a - b);
    await tx.$queryRaw`SELECT id FROM accounts WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;

    // 2. Read AFTER locking, so we see the latest committed balance.
    const from = await tx.account.findUniqueOrThrow({ where: { id: fromId } });
    if (from.balance.lessThan(amount)) throw new Error("Insufficient funds"); // -> ROLLBACK
    await sleep(50); // same delay as the unsafe version — but now nobody can sneak in

    // 3. Write. decrement/increment = "balance = balance - $1" computed inside the DB.
    await tx.account.update({ where: { id: fromId }, data: { balance: { decrement: amount } } });
    await tx.account.update({ where: { id: toId }, data: { balance: { increment: amount } } });
  }); // <- COMMIT here: both updates become visible together, and the locks are released
}

// ─── Run the experiment ─────────────────────────────────────────────────────
async function runExperiment(label: string, transfer: typeof safeTransfer) {
  const { aliceId, bobId } = await resetAccounts();

  // Start all 10 at once. Promise.allSettled waits for every one, success or failure.
  const results = await Promise.allSettled(
    Array.from({ length: 10 }, () => transfer(aliceId, bobId, "30.00")),
  );
  const ok = results.filter((r) => r.status === "fulfilled").length;

  const [alice, bob] = await Promise.all([
    prisma.account.findUniqueOrThrow({ where: { id: aliceId } }),
    prisma.account.findUniqueOrThrow({ where: { id: bobId } }),
  ]);
  const total = alice.balance.plus(bob.balance);
  const correct = ok === 3 && total.equals(new Decimal("100.00"));

  console.log(`\n${label}`);
  console.log(`  succeeded: ${ok}/10   failed: ${10 - ok}/10`);
  console.log(`  Alice: ${alice.balance.toFixed(2)}   Bob: ${bob.balance.toFixed(2)}   total: ${total.toFixed(2)}`);
  if (correct) {
    console.log("  ✅ correct");
  } else {
    console.log(`  ❌ WRONG — ${ok} transfers reported success (= ${(ok * 30).toFixed(2)} sent from a 100.00 balance),`);
    console.log(`     but Bob only received ${bob.balance.toFixed(2)}. Updates overwrote each other ("lost updates").`);
  }
}

await runExperiment("UNSAFE (no transaction, no lock)", unsafeTransfer);
await runExperiment("SAFE ($transaction + FOR UPDATE)", safeTransfer);
await prisma.$disconnect(); // close the connection pool so the script can exit
