import { prisma } from "../../db.js";
import { audit } from "../../lib/audit.js";
import { SYSTEM_WALLET_ID } from "../../lib/constants.js";
import { HttpError } from "../../lib/http-error.js";
import { maskPhone } from "../../lib/mask.js";
import { formatMoney } from "../../lib/money.js";
import { chargePayment, type PaymentMethod } from "../../lib/payment-gateway.js";
import { generateReference } from "../../lib/reference.js";
import { Prisma, type TransactionType } from "../../generated/prisma/client.js";

// ─── Shared: how a transaction looks to the user (list item + receipt) ───────

// What we load for every transaction view. `ledgerEntries` is filtered to the
// viewer's own wallet, so we get THEIR balanceAfter, never the other party's.
function transactionSelect(myWalletId: string) {
    return {
        id: true,
        reference: true,
        type: true,
        status: true,
        amount: true,
        currency: true,
        description: true,
        fromWalletId: true,
        toWalletId: true,
        createdAt: true,
        ledgerEntries: {
            where: { walletId: myWalletId },
            select: { direction: true, balanceAfter: true },
        },
        // The owners of both wallets, so we can show "To Bob" / "From Alice".
        // (The SYSTEM wallet has no user, so for top-ups this is null.)
        fromWallet: { select: { user: { select: { name: true, phone: true } } } },
        toWallet: { select: { user: { select: { name: true, phone: true } } } },
        relatedTransaction: { select: { reference: true } },
        refund: { select: { reference: true } },
    } satisfies Prisma.TransactionSelect;
}

type TransactionRow = Prisma.TransactionGetPayload<{ select: ReturnType<typeof transactionSelect> }>;

export function toTransactionView(tx: TransactionRow, myWalletId: string) {
    const myEntry = tx.ledgerEntries[0]; // undefined for PENDING / FAILED (no money moved)
    // From the viewer's point of view: did money come IN or go OUT?
    const direction = myEntry?.direction ?? (tx.toWalletId === myWalletId ? "CREDIT" : "DEBIT");
    // The OTHER person: the receiver if I sent it, the sender if I received it.
    const other = direction === "DEBIT" ? tx.toWallet.user : tx.fromWallet.user;
    return {
        reference: tx.reference,
        type: tx.type,
        status: tx.status,
        direction,
        amount: formatMoney(tx.amount),
        currency: tx.currency,
        description: tx.description,
        balanceAfter: myEntry ? formatMoney(myEntry.balanceAfter) : null,
        counterparty: other ? { name: other.name, phone: maskPhone(other.phone) } : null,
        relatedReference: tx.relatedTransaction?.reference ?? tx.refund?.reference ?? null,
        createdAt: tx.createdAt,
    };
}

export type TransactionView = ReturnType<typeof toTransactionView>;

// Only transactions where the viewer's wallet is the sender or the receiver.
function belongsTo(walletId: string): Prisma.TransactionWhereInput {
    return { OR: [{ fromWalletId: walletId }, { toWalletId: walletId }] };
}

export async function getUserWalletId(userId: string): Promise<string> {
    const wallet = await prisma.wallet.findUnique({ where: { userId }, select: { id: true } });
    if (!wallet) throw new HttpError(404, "Wallet not found");
    return wallet.id;
}

// ─── Top-up ──────────────────────────────────────────────────────────────────

interface TopUpInput {
    userId: string;
    amount: string; // "50.00"
    paymentMethod: PaymentMethod;
    idempotencyKey: string;
    requestHash: string;
    ip: string | undefined;
}

export interface TopUpResult {
    transaction: TransactionView;
    replayed: boolean; // true = this key was seen before; we're returning the original result
}

export async function topUp(input: TopUpInput): Promise<TopUpResult> {
    const walletId = await getUserWalletId(input.userId);

    // ── STEP 1: Reserve the idempotency key by inserting a PENDING transaction. ──
    // The UNIQUE (initiated_by_id, idempotency_key) constraint guarantees only ONE
    // request per key gets past this point, even if two arrive at the same millisecond.
    let pending: { id: string };
    try {
        pending = await prisma.transaction.create({
            data: {
                reference: generateReference(),
                type: "TOPUP",
                status: "PENDING",
                amount: input.amount,
                description: `Top-up via ${input.paymentMethod}`,
                fromWalletId: SYSTEM_WALLET_ID,
                toWalletId: walletId,
                initiatedById: input.userId,
                idempotencyKey: input.idempotencyKey,
                requestHash: input.requestHash,
            },
            select: { id: true },
        });
    } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            return replay(input, walletId); // this key was used before
        }
        throw err;
    }

    // ── STEP 2: Charge the payment gateway. ──
    // Deliberately OUTSIDE any DB transaction: never hold row locks while waiting on the network.
    const payment = await chargePayment(input.amount, input.paymentMethod);

    if (!payment.approved) {
        await prisma.transaction.update({ where: { id: pending.id }, data: { status: "FAILED" } });
        await audit({
            action: "wallet.topup_failed",
            userId: input.userId,
            details: { transactionId: pending.id, amount: input.amount, reason: payment.declineReason },
            ip: input.ip,
        });
        return { transaction: await loadView(pending.id, walletId), replayed: false };
    }

    // ── STEP 3: Move the money — one DB transaction, all or nothing. ──
    await prisma.$transaction(async (tx) => {
        // 3a. Lock both wallet rows, always in id order (SYSTEM's 000...1 sorts first) to avoid deadlocks.
        //     Any other request touching these wallets waits here until we COMMIT.
        const ids = [SYSTEM_WALLET_ID, walletId].sort();
        await tx.$queryRaw`SELECT id FROM wallets WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;

        // 3b. Update balances. increment/decrement = "balance = balance ± amount", computed by Postgres.
        const userWallet = await tx.wallet.update({
            where: { id: walletId },
            data: { balance: { increment: input.amount } },
            select: { balance: true },
        });
        const systemWallet = await tx.wallet.update({
            where: { id: SYSTEM_WALLET_ID },
            data: { balance: { decrement: input.amount } },
            select: { balance: true },
        });

        // 3c. Double-entry ledger: the user sees the CREDIT; the SYSTEM DEBIT keeps the books balanced.
        await tx.ledgerEntry.createMany({
            data: [
                { transactionId: pending.id, walletId: SYSTEM_WALLET_ID, direction: "DEBIT", amount: input.amount, balanceAfter: systemWallet.balance },
                { transactionId: pending.id, walletId, direction: "CREDIT", amount: input.amount, balanceAfter: userWallet.balance },
            ],
        });

        // 3d. PENDING -> SUCCESS. The `status: "PENDING"` condition is a safety net:
        //     if something else already finalised this row, count is 0 and we roll everything back.
        const updated = await tx.transaction.updateMany({
            where: { id: pending.id, status: "PENDING" },
            data: { status: "SUCCESS" },
        });
        if (updated.count !== 1) throw new Error(`Top-up ${pending.id} was not PENDING`);

        await audit(
            { action: "wallet.topup", userId: input.userId, details: { transactionId: pending.id, amount: input.amount }, ip: input.ip },
            tx,
        );
    });

    return { transaction: await loadView(pending.id, walletId), replayed: false };
}

// Same key seen again: return the ORIGINAL result — but only if it's really the same request.
async function replay(input: TopUpInput, walletId: string): Promise<TopUpResult> {
    const existing = await prisma.transaction.findUniqueOrThrow({
        where: { initiatedById_idempotencyKey: { initiatedById: input.userId, idempotencyKey: input.idempotencyKey } },
        select: { id: true, type: true, requestHash: true, status: true },
    });

    if (existing.type !== "TOPUP" || existing.requestHash !== input.requestHash) {
        // 422 Unprocessable: same key, different request. Probably a client bug — refuse loudly.
        throw new HttpError(422, "This Idempotency-Key was already used for a different request");
    }
    if (existing.status === "PENDING") {
        // The first request is still talking to the gateway. Client should retry shortly.
        throw new HttpError(409, "A request with this Idempotency-Key is still being processed. Retry shortly.");
    }
    return { transaction: await loadView(existing.id, walletId), replayed: true };
}

export async function loadView(transactionId: string, walletId: string): Promise<TransactionView> {
    const tx = await prisma.transaction.findUniqueOrThrow({
        where: { id: transactionId },
        select: transactionSelect(walletId),
    });
    return toTransactionView(tx, walletId);
}

// ─── History & receipts ──────────────────────────────────────────────────────

interface ListFilters {
    page: number;
    limit: number;
    type?: TransactionType | undefined;
    createdFrom?: Date | undefined;
    createdBefore?: Date | undefined;
}

export async function listTransactions(userId: string, f: ListFilters) {
    const walletId = await getUserWalletId(userId);

    const where: Prisma.TransactionWhereInput = {
        AND: [
            belongsTo(walletId),
            f.type ? { type: f.type } : {},
            { createdAt: { gte: f.createdFrom, lt: f.createdBefore } }, // undefined = no limit on that side
        ],
    };

    // Run COUNT and the page query in parallel, each on its own pooled connection.
    // (Not inside $transaction([...]): that forces both onto ONE connection, and Prisma loads the
    // relations below with several parallel queries, which the pg driver warns about.)
    const [total, rows] = await Promise.all([
        prisma.transaction.count({ where }),
        prisma.transaction.findMany({
            where,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }], // id breaks ties -> stable page order
            skip: (f.page - 1) * f.limit,
            take: f.limit,
            select: transactionSelect(walletId),
        }),
    ]);

    return {
        data: rows.map((row) => toTransactionView(row, walletId)),
        pagination: { page: f.page, limit: f.limit, total, totalPages: Math.ceil(total / f.limit) },
    };
}

export async function getReceipt(userId: string, reference: string): Promise<TransactionView> {
    const walletId = await getUserWalletId(userId);
    // The ownership check is PART of the query. Someone else's reference -> not found -> 404.
    const tx = await prisma.transaction.findFirst({
        where: { reference, ...belongsTo(walletId) },
        select: transactionSelect(walletId),
    });
    // 404, not 403: don't even confirm that the reference exists.
    if (!tx) throw new HttpError(404, "Transaction not found");
    return toTransactionView(tx, walletId);
}