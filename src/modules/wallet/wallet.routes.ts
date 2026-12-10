import { Router } from "express";
import { prisma } from "../../db.js";
import { HttpError } from "../../lib/http-error.js";
import { currentUser, requireAuth } from "../../middleware/auth.js";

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