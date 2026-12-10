import { prisma } from "../../db.js";
import { Prisma } from "../../generated/prisma/client.js";
import { audit } from "../../lib/audit.js";
import { SYSTEM_WALLET_ID } from "../../lib/constants.js";
import { HttpError } from "../../lib/http-error.js";
import { hashRequest } from "../../lib/idempotency.js";
import { maskAccount } from "../../lib/mask.js";
import { BANKS, sendPayout, type BankAccount } from "../../lib/payout-gateway.js";
import { generateReference } from "../../lib/reference.js";
import { verifyPin } from "../auth/pin.service.js";
import { getUserWalletId, loadView, type TransactionView } from "./wallet.service.js";

interface WithdrawInput {
  userId: string;
  amount: string; // "50.00"
  pin: string;
  bankAccount: BankAccount;
  idempotencyKey: string;
  ip: string | undefined;
}

// Why a withdrawal ended up FAILED (null = it didn't fail).
export type WithdrawFailure = "INSUFFICIENT_FUNDS" | "PAYOUT_REJECTED" | null;

export interface WithdrawResult {
  transaction: TransactionView;
  failure: WithdrawFailure;
  replayed: boolean;
}

class InsufficientFundsError extends Error {}

// Lock the user's wallet and the SYSTEM wallet, always in id order (SYSTEM 000...1 sorts first).
async function lockWallets(tx: Prisma.TransactionClient, walletId: string): Promise<void> {
  const ids = [SYSTEM_WALLET_ID, walletId].sort();
  await tx.$queryRaw`SELECT id FROM wallets WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
}

export async function withdraw(input: WithdrawInput): Promise<WithdrawResult> {
  const walletId = await getUserWalletId(input.userId);
  await verifyPin(input.userId, input.pin, input.ip);

  const { bankCode, accountNumber } = input.bankAccount;
  const requestHash = hashRequest({ type: "WITHDRAW", amount: input.amount, bankCode, accountNumber });

  const base = {
    type: "WITHDRAW" as const,
    amount: input.amount,
    description: `Withdrawal to ${BANKS[bankCode]} ${maskAccount(accountNumber)}`,
    fromWalletId: walletId,
    toWalletId: SYSTEM_WALLET_ID,
    initiatedById: input.userId,
    idempotencyKey: input.idempotencyKey,
    requestHash,
  };

  // ── STEP 1: Take the money out FIRST, and mark the withdrawal PENDING. ──
  // Holding the funds before calling the bank means the user can't spend the same money
  // (e.g. with a transfer) while we wait for the bank.
  let withdrawalId: string;
  try {
    withdrawalId = await prisma.$transaction(async (tx) => {
      await lockWallets(tx, walletId); // lock FIRST (see transfer.service.ts for the deadlock story)

      const created = await tx.transaction.create({
        data: { ...base, reference: generateReference(), status: "PENDING" },
        select: { id: true },
      });

      const wallet = await tx.wallet.findUniqueOrThrow({ where: { id: walletId }, select: { balance: true } });
      if (wallet.balance.lessThan(input.amount)) throw new InsufficientFundsError();

      const user = await tx.wallet.update({
        where: { id: walletId },
        data: { balance: { decrement: input.amount } },
        select: { balance: true },
      });
      const system = await tx.wallet.update({
        where: { id: SYSTEM_WALLET_ID },
        data: { balance: { increment: input.amount } },
        select: { balance: true },
      });
      await tx.ledgerEntry.createMany({
        data: [
          { transactionId: created.id, walletId, direction: "DEBIT", amount: input.amount, balanceAfter: user.balance },
          { transactionId: created.id, walletId: SYSTEM_WALLET_ID, direction: "CREDIT", amount: input.amount, balanceAfter: system.balance },
        ],
      });
      return created.id;
    });
  } catch (err) {
    if (err instanceof InsufficientFundsError) return recordInsufficientFunds(input, base, walletId);
    if (isUniqueViolation(err)) return replay(input.userId, input.idempotencyKey, requestHash, walletId);
    throw err;
  }

  // ── STEP 2: Ask the bank to pay out (outside any DB transaction — never hold locks on the network). ──
  const payout = await sendPayout(input.amount, input.bankAccount);

  // ── STEP 3a: Paid. PENDING -> SUCCESS. ──
  if (payout.paid) {
    await prisma.transaction.update({ where: { id: withdrawalId, status: "PENDING" }, data: { status: "SUCCESS" } });
    await audit({
      action: "wallet.withdraw",
      userId: input.userId,
      details: { transactionId: withdrawalId, amount: input.amount, bankCode, payoutRef: payout.payoutRef },
      ip: input.ip,
    });
    return { transaction: await loadView(withdrawalId, walletId), failure: null, replayed: false };
  }

  // ── STEP 3b: Rejected. Give the money back with a NEW "REFUND" transaction. ──
  // We never edit or delete ledger entries: the statement shows "-50 withdrawal" then "+50 refund".
  await prisma.$transaction(async (tx) => {
    await lockWallets(tx, walletId);

    const refund = await tx.transaction.create({
      data: {
        reference: generateReference(),
        type: "REFUND",
        status: "SUCCESS",
        amount: input.amount,
        description: `Refund: ${payout.reason}`,
        fromWalletId: SYSTEM_WALLET_ID,
        toWalletId: walletId,
        initiatedById: input.userId,
        idempotencyKey: `refund-${withdrawalId}`, // unique per withdrawal
        requestHash: hashRequest({ type: "REFUND", of: withdrawalId }),
        relatedTransactionId: withdrawalId, // @unique: a second refund for the same withdrawal fails
      },
      select: { id: true },
    });
    const user = await tx.wallet.update({
      where: { id: walletId },
      data: { balance: { increment: input.amount } },
      select: { balance: true },
    });
    const system = await tx.wallet.update({
      where: { id: SYSTEM_WALLET_ID },
      data: { balance: { decrement: input.amount } },
      select: { balance: true },
    });
    await tx.ledgerEntry.createMany({
      data: [
        { transactionId: refund.id, walletId: SYSTEM_WALLET_ID, direction: "DEBIT", amount: input.amount, balanceAfter: system.balance },
        { transactionId: refund.id, walletId, direction: "CREDIT", amount: input.amount, balanceAfter: user.balance },
      ],
    });

    const updated = await tx.transaction.updateMany({
      where: { id: withdrawalId, status: "PENDING" },
      data: { status: "FAILED" },
    });
    if (updated.count !== 1) throw new Error(`Withdrawal ${withdrawalId} was not PENDING`);

    await audit(
      {
        action: "wallet.withdraw_failed",
        userId: input.userId,
        details: { transactionId: withdrawalId, refundId: refund.id, amount: input.amount, reason: payout.reason },
        ip: input.ip,
      },
      tx,
    );
  });

  return { transaction: await loadView(withdrawalId, walletId), failure: "PAYOUT_REJECTED", replayed: false };
}

// Not enough money: nothing moved. Save a FAILED row so it shows in history and replays the same way.
async function recordInsufficientFunds(
  input: WithdrawInput,
  base: Omit<Prisma.TransactionUncheckedCreateInput, "reference" | "status">,
  walletId: string,
): Promise<WithdrawResult> {
  try {
    const failed = await prisma.transaction.create({
      data: { ...base, reference: generateReference(), status: "FAILED" },
      select: { id: true },
    });
    await audit({
      action: "wallet.withdraw_failed",
      userId: input.userId,
      details: { transactionId: failed.id, amount: input.amount, reason: "insufficient_funds" },
      ip: input.ip,
    });
    return { transaction: await loadView(failed.id, walletId), failure: "INSUFFICIENT_FUNDS", replayed: false };
  } catch (err) {
    if (isUniqueViolation(err)) return replay(input.userId, input.idempotencyKey, base.requestHash, walletId);
    throw err;
  }
}

async function replay(userId: string, idempotencyKey: string, requestHash: string, walletId: string): Promise<WithdrawResult> {
  const existing = await prisma.transaction.findUniqueOrThrow({
    where: { initiatedById_idempotencyKey: { initiatedById: userId, idempotencyKey } },
    select: { id: true, type: true, requestHash: true, status: true, refund: { select: { id: true } } },
  });
  if (existing.type !== "WITHDRAW" || existing.requestHash !== requestHash) {
    throw new HttpError(422, "This Idempotency-Key was already used for a different request", "IDEMPOTENCY_KEY_REUSED");
  }
  if (existing.status === "PENDING") {
    throw new HttpError(409, "A request with this Idempotency-Key is still being processed. Retry shortly.");
  }
  // A FAILED withdrawal with a refund was rejected by the bank; without one, there wasn't enough money.
  const failure: WithdrawFailure =
    existing.status === "SUCCESS" ? null : existing.refund ? "PAYOUT_REJECTED" : "INSUFFICIENT_FUNDS";
  return { transaction: await loadView(existing.id, walletId), failure, replayed: true };
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}
