import { Router } from "express";
import { prisma } from "../../db.js";
import { HttpError } from "../../lib/http-error.js";
import { getIdempotencyKey, hashRequest } from "../../lib/idempotency.js";
import { currentUser, requireAuth } from "../../middleware/auth.js";
import { transfer } from "./transfer.service.js";
import { getReceipt, listTransactions, topUp } from "./wallet.service.js";
import { withdraw } from "./withdraw.service.js";
import { listTransactionsQuerySchema, referenceParamSchema, topUpSchema, transferSchema, withdrawSchema } from "./wallet.schemas.js";

export const walletRouter = Router();

// Every route in this router requires a logged-in user.
walletRouter.use(requireAuth);

// ─── GET /wallet ─────────────────────────────────────────────────────────────
walletRouter.get("/", async (req, res) => {
    // Look up by the logged-in user's id — never by an id from the URL —
    // so a user can only ever see their OWN wallet.
    const wallet = await prisma.wallet.findUnique({
        where: { userId: currentUser(req).id },
        select: { id: true, balance: true, currency: true, updatedAt: true },
    });
    if (!wallet) throw new HttpError(404, "Wallet not found");

    res.json({
        id: wallet.id,
        balance: wallet.balance.toFixed(2), // money as a string, always 2 decimals: "0.00"
        currency: wallet.currency,
        updatedAt: wallet.updatedAt,
    });
});

// ─── POST /wallet/topup ──────────────────────────────────────────────────────
// Headers: Idempotency-Key: <unique per attempt>   Body: { "amount": "50.00", "paymentMethod": "FPX" }
walletRouter.post("/topup", async (req, res) => {
    const idempotencyKey = getIdempotencyKey(req);
    const body = topUpSchema.parse(req.body);

    const result = await topUp({
        userId: currentUser(req).id,
        amount: body.amount,
        paymentMethod: body.paymentMethod,
        idempotencyKey,
        requestHash: hashRequest({ type: "TOPUP", amount: body.amount, paymentMethod: body.paymentMethod }),
        ip: req.ip,
    });

    // Tell the client whether this is a replay of an earlier request.
    if (result.replayed) res.set("Idempotent-Replayed", "true");

    // Same status code for the original and the replay, so the client sees an identical response.
    if (result.transaction.status === "FAILED") {
        res.status(402).json({ error: "Payment was declined", transaction: result.transaction }); // 402 Payment Required
        return;
    }
    res.status(201).json({ transaction: result.transaction });
});

// ─── POST /wallet/withdraw ───────────────────────────────────────────────────
// Headers: Idempotency-Key
// Body: { "amount": "50.00", "pin": "481920",
//         "bankAccount": { "bankCode": "MBB", "accountNumber": "1234567890", "accountName": "Akmal" } }
walletRouter.post("/withdraw", async (req, res) => {
    const idempotencyKey = getIdempotencyKey(req);
    const body = withdrawSchema.parse(req.body);

    const result = await withdraw({ userId: currentUser(req).id, ...body, idempotencyKey, ip: req.ip });

    if (result.replayed) res.set("Idempotent-Replayed", "true");
    if (result.failure === "INSUFFICIENT_FUNDS") {
        res.status(422).json({ error: "Insufficient balance", code: result.failure, transaction: result.transaction });
        return;
    }
    if (result.failure === "PAYOUT_REJECTED") {
        res.status(422).json({
            error: "The bank rejected the payout. The money has been returned to your wallet.",
            code: result.failure,
            transaction: result.transaction,
        });
        return;
    }
    res.status(201).json({ transaction: result.transaction });
});

// ─── GET /wallet/transactions?page=1&limit=20&type=TOPUP&from=2026-12-01&to=2026-12-31 ─
walletRouter.get("/transactions", async (req, res) => {
    const query = listTransactionsQuerySchema.parse(req.query);
    res.json(await listTransactions(currentUser(req).id, query));
});

// ─── POST /wallet/transfer ───────────────────────────────────────────────────
// Headers: Idempotency-Key   Body: { "to": "012-345 6789" | "bob@x.com", "amount": "30.00", "pin": "481920", "description"?: "Lunch" }
walletRouter.post("/transfer", async (req, res) => {
    const idempotencyKey = getIdempotencyKey(req);
    const body = transferSchema.parse(req.body);

    const result = await transfer({ userId: currentUser(req).id, ...body, idempotencyKey, ip: req.ip });

    if (result.replayed) res.set("Idempotent-Replayed", "true");
    if (result.transaction.status === "FAILED") {
        res.status(422).json({ error: "Insufficient balance", code: "INSUFFICIENT_FUNDS", transaction: result.transaction });
        return;
    }
    res.status(201).json({ transaction: result.transaction });
});

// ─── GET /wallet/transactions/:reference ── a single receipt ─────────────────
walletRouter.get("/transactions/:reference", async (req, res) => {
    const { reference } = referenceParamSchema.parse(req.params);
    res.json({ transaction: await getReceipt(currentUser(req).id, reference) });
});