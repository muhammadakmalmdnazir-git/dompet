import { prisma } from "../../db.js";
import { Prisma } from "../../generated/prisma/client.js";
import { audit } from "../../lib/audit.js";
import { HttpError } from "../../lib/http-error.js";
import { hashRequest } from "../../lib/idempotency.js";
import { generateReference } from "../../lib/reference.js";
import { normaliseMalaysianMobile } from "../auth/auth.schemas.js";
import { verifyPin } from "../auth/pin.service.js";
import { getUserWalletId, loadView, type TransactionView } from "./wallet.service.js";

interface TransferInput {
    userId: string;
    to: string; // email or phone, as typed by the user
    amount: string; // "30.00"
    pin: string;
    description?: string | undefined;
    idempotencyKey: string;
    ip: string | undefined;
}

export interface TransferResult {
    transaction: TransactionView;
    replayed: boolean;
}

// Thrown INSIDE the DB transaction to make Prisma roll it back.
class InsufficientFundsError extends Error { }

export async function transfer(input: TransferInput): Promise<TransferResult> {
    const fromWalletId = await getUserWalletId(input.userId);
    const recipient = await findRecipient(input.to);

    if (recipient.walletId === fromWalletId) {
        throw new HttpError(400, "You cannot transfer to yourself", "SELF_TRANSFER");
    }
    if (recipient.status === "FROZEN") {
        throw new HttpError(422, "This recipient cannot receive transfers", "RECIPIENT_UNAVAILABLE");
    }

    // PIN first: a wrong PIN never reaches the money code (and a replay still needs the right PIN).
    await verifyPin(input.userId, input.pin, input.ip);

    // Fingerprint of WHAT is being sent. The PIN is deliberately NOT part of it:
    // only 1,000,000 PINs exist, so a hash containing it could be brute-forced back to the PIN.
    const requestHash = hashRequest({
        type: "TRANSFER",
        toWalletId: recipient.walletId,
        amount: input.amount,
        description: input.description ?? "",
    });

    const base = {
        type: "TRANSFER" as const,
        amount: input.amount,
        description: input.description ?? null,
        fromWalletId,
        toWalletId: recipient.walletId,
        initiatedById: input.userId,
        idempotencyKey: input.idempotencyKey,
        requestHash,
    };

    try {
        const transactionId = await prisma.$transaction(async (tx) => {
            // 1. Lock BOTH wallets in id order — the VERY FIRST thing in the transaction.
            //    Alice->Bob and Bob->Alice at the same moment both lock the lower id first,
            //    so they queue instead of deadlocking.
            //    (Why first? Inserting a row with foreign keys to these wallets makes Postgres take a
            //    shared "KEY SHARE" lock on them. If two requests both did that BEFORE asking for
            //    FOR UPDATE, each would wait for the other's shared lock forever: a deadlock.)
            const ids = [fromWalletId, recipient.walletId].sort();
            await tx.$queryRaw`SELECT id FROM wallets WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;

            // 2. Insert the transaction row. It claims the idempotency key: a second request with the
            //    same key fails here with P2002 (-> replay). If anything below throws, this row is
            //    rolled back together with everything else.
            const created = await tx.transaction.create({
                data: { ...base, reference: generateReference(), status: "SUCCESS" },
                select: { id: true },
            });

            // 3. Check the balance AFTER locking — now nobody else can change it until we commit.
            const sender = await tx.wallet.findUniqueOrThrow({ where: { id: fromWalletId }, select: { balance: true } });
            if (sender.balance.lessThan(input.amount)) throw new InsufficientFundsError();

            // 4. Move the money.
            const from = await tx.wallet.update({
                where: { id: fromWalletId },
                data: { balance: { decrement: input.amount } },
                select: { balance: true },
            });
            const to = await tx.wallet.update({
                where: { id: recipient.walletId },
                data: { balance: { increment: input.amount } },
                select: { balance: true },
            });

            // 5. Double-entry: DEBIT the sender, CREDIT the receiver.
            await tx.ledgerEntry.createMany({
                data: [
                    { transactionId: created.id, walletId: fromWalletId, direction: "DEBIT", amount: input.amount, balanceAfter: from.balance },
                    { transactionId: created.id, walletId: recipient.walletId, direction: "CREDIT", amount: input.amount, balanceAfter: to.balance },
                ],
            });

            await audit(
                {
                    action: "wallet.transfer",
                    userId: input.userId,
                    details: { transactionId: created.id, toUserId: recipient.userId, amount: input.amount },
                    ip: input.ip,
                },
                tx,
            );
            return created.id;
        });

        return { transaction: await loadView(transactionId, fromWalletId), replayed: false };
    } catch (err) {
        if (err instanceof InsufficientFundsError) {
            return recordFailedTransfer(input, base, fromWalletId);
        }
        if (isUniqueViolation(err)) {
            return replay(input.userId, input.idempotencyKey, requestHash, fromWalletId);
        }
        throw err;
    }
}

// The money transaction was rolled back. Save a FAILED row (no ledger entries, no balance change)
// so it shows in the history — and so retrying the same key returns this same failure.
async function recordFailedTransfer(
    input: TransferInput,
    base: Omit<Prisma.TransactionUncheckedCreateInput, "reference" | "status">,
    fromWalletId: string,
): Promise<TransferResult> {
    try {
        const failed = await prisma.transaction.create({
            data: { ...base, reference: generateReference(), status: "FAILED" },
            select: { id: true },
        });
        await audit({
            action: "wallet.transfer_failed",
            userId: input.userId,
            details: { transactionId: failed.id, amount: input.amount, reason: "insufficient_funds" },
            ip: input.ip,
        });
        return { transaction: await loadView(failed.id, fromWalletId), replayed: false };
    } catch (err) {
        // A concurrent request with the same key recorded its result first.
        if (isUniqueViolation(err)) return replay(input.userId, input.idempotencyKey, base.requestHash, fromWalletId);
        throw err;
    }
}

async function replay(userId: string, idempotencyKey: string, requestHash: string, walletId: string): Promise<TransferResult> {
    const existing = await prisma.transaction.findUniqueOrThrow({
        where: { initiatedById_idempotencyKey: { initiatedById: userId, idempotencyKey } },
        select: { id: true, type: true, requestHash: true },
    });
    if (existing.type !== "TRANSFER" || existing.requestHash !== requestHash) {
        throw new HttpError(422, "This Idempotency-Key was already used for a different request", "IDEMPOTENCY_KEY_REUSED");
    }
    return { transaction: await loadView(existing.id, walletId), replayed: true };
}

async function findRecipient(to: string) {
    const where: Prisma.UserWhereUniqueInput | null = to.includes("@")
        ? { email: to.toLowerCase() }
        : (() => {
            const phone = normaliseMalaysianMobile(to);
            return phone ? { phone } : null;
        })();
    if (!where) throw new HttpError(400, "Recipient must be an email or a Malaysian mobile number", "INVALID_RECIPIENT");

    const user = await prisma.user.findUnique({
        where,
        select: { id: true, status: true, wallet: { select: { id: true } } },
    });
    if (!user?.wallet) throw new HttpError(404, "No Dompet user found with that email or phone", "RECIPIENT_NOT_FOUND");
    return { userId: user.id, status: user.status, walletId: user.wallet.id };
}

function isUniqueViolation(err: unknown): boolean {
    return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}