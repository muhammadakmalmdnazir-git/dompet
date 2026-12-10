import { Router } from "express";
import { prisma } from "../../db.js";
import { Prisma } from "../../generated/prisma/client.js";
import { audit } from "../../lib/audit.js";
import { HttpError } from "../../lib/http-error.js";
import { ACCESS_TOKEN_TTL_SECONDS, signAccessToken } from "../../lib/jwt.js";
import { DUMMY_HASH, hashSecret, verifySecret } from "../../lib/password.js";
import { currentUser, requireAuth } from "../../middleware/auth.js";
import { loginSchema, registerSchema, setPinSchema } from "./auth.schemas.js";
import { setPin } from "./pin.service.js";

export const authRouter = Router();

// The fields we're happy to send to the client. passwordHash / pinHash are never selected.
const publicUserSelect = {
    id: true,
    name: true,
    email: true,
    phone: true,
    role: true,
    status: true,
    createdAt: true,
} satisfies Prisma.UserSelect;

// ─── POST /auth/register ─────────────────────────────────────────────────────
authRouter.post("/register", async (req, res) => {
    const input = registerSchema.parse(req.body); // throws ZodError -> 400
    const passwordHash = await hashSecret(input.password);

    try {
        const user = await prisma.$transaction(async (tx) => {
            // ONE query creates the user AND their wallet ("nested create").
            // Prisma runs it atomically: you can never end up with a user without a wallet.
            const created = await tx.user.create({
                data: {
                    name: input.name,
                    email: input.email,
                    phone: input.phone ?? null,
                    passwordHash,
                    wallet: { create: {} }, // all wallet fields have defaults: USER, MYR, 0.00
                },
                select: { ...publicUserSelect, wallet: { select: { id: true, balance: true, currency: true } } },
            });
            // Same transaction: if the audit insert fails, the registration is rolled back too.
            await audit({ action: "auth.register", userId: created.id, ip: req.ip }, tx);
            return created;
        });

        const { wallet, ...publicUser } = user;
        res.status(201).json({
            user: publicUser,
            wallet: wallet && { id: wallet.id, balance: wallet.balance.toFixed(2), currency: wallet.currency },
        });
    } catch (err) {
        // P2002 = unique constraint violated (email or phone already used).
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            throw new HttpError(409, "Email or phone number is already registered");
        }
        throw err;
    }
});

// ─── POST /auth/login ────────────────────────────────────────────────────────
authRouter.post("/login", async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, passwordHash: true, status: true },
    });

    // Always run bcrypt — even for an unknown email — so both failures take the same time.
    const passwordOk = await verifySecret(password, user?.passwordHash ?? DUMMY_HASH);

    if (!user || !passwordOk) {
        await audit({
            action: "auth.login_failed",
            userId: user?.id ?? null,
            details: { email, reason: user ? "wrong_password" : "unknown_email" },
            ip: req.ip,
        });
        // Same message for both cases: don't tell attackers which emails exist.
        throw new HttpError(401, "Invalid email or password");
    }

    // Checked only AFTER the password is correct, so strangers can't probe which accounts are frozen.
    if (user.status === "FROZEN") {
        await audit({ action: "auth.login_failed", userId: user.id, details: { reason: "account_frozen" }, ip: req.ip });
        throw new HttpError(403, "Account is frozen. Please contact support.");
    }

    await audit({ action: "auth.login", userId: user.id, ip: req.ip });
    res.json({
        accessToken: signAccessToken(user.id),
        tokenType: "Bearer",
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });
});

// ─── GET /auth/me (protected) ────────────────────────────────────────────────
authRouter.get("/me", requireAuth, async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({
        where: { id: currentUser(req).id },
        select: { ...publicUserSelect, pinHash: true },
    });
    const { pinHash, ...publicUser } = user;
    res.json({ user: { ...publicUser, hasPin: pinHash !== null } }); // say IF a PIN is set, never the hash
});


// ─── POST /auth/pin (protected) ── set or change the 6-digit transaction PIN ──
// Body: { "pin": "481920", "password": "<account password>" }
authRouter.post("/pin", requireAuth, async (req, res) => {
    const { pin, password } = setPinSchema.parse(req.body);
    await setPin(currentUser(req).id, pin, password, req.ip);
    res.status(204).end();
});