import { prisma } from "../../db.js";
import { audit } from "../../lib/audit.js";
import { HttpError } from "../../lib/http-error.js";
import { hashSecret, verifySecret } from "../../lib/password.js";

export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCK_MINUTES = 15;

// ─── Set / change the PIN (always requires the account password) ─────────────
export async function setPin(userId: string, pin: string, password: string, ip: string | undefined): Promise<void> {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });

    // Asking for the password means a stolen token alone can't set a PIN and start sending money.
    if (!(await verifySecret(password, user.passwordHash))) {
        await audit({ action: "auth.pin_set_failed", userId, details: { reason: "wrong_password" }, ip });
        throw new HttpError(403, "Password is incorrect", "PASSWORD_INCORRECT");
    }

    await prisma.user.update({
        where: { id: userId },
        // A new PIN also clears any lockout.
        data: { pinHash: await hashSecret(pin), pinFailedAttempts: 0, pinLockedUntil: null },
    });
    await audit({ action: "auth.pin_set", userId, ip });
}

// ─── Check the PIN before moving money ───────────────────────────────────────
export async function verifyPin(userId: string, pin: string, ip: string | undefined): Promise<void> {
    // STEP 1: "Reserve" an attempt BEFORE checking the PIN, in ONE atomic UPDATE.
    // It only matches if a PIN is set, the user isn't locked, and fewer than 5 attempts are in use.
    // Why reserve first? If we checked first and counted later, an attacker could fire
    // 100 guesses in parallel and all 100 would be checked before the counter caught up.
    // This way, at most 5 guesses can ever be in progress.
    const reserved = await prisma.$queryRaw<{ pin_hash: string; attempts: number }[]>`
    UPDATE users
       SET pin_failed_attempts = pin_failed_attempts + 1
     WHERE id = ${userId}::uuid
       AND pin_hash IS NOT NULL
       AND (pin_locked_until IS NULL OR pin_locked_until <= now())
       AND pin_failed_attempts < ${MAX_PIN_ATTEMPTS}
 RETURNING pin_hash, pin_failed_attempts AS attempts`;

    const row = reserved[0];
    if (!row) {
        // Nothing matched: find out which rule blocked it, to give a useful error.
        const user = await prisma.user.findUniqueOrThrow({
            where: { id: userId },
            select: { pinHash: true, pinLockedUntil: true },
        });
        if (!user.pinHash) throw new HttpError(403, "Set a transaction PIN first (POST /auth/pin)", "PIN_NOT_SET");
        if (user.pinLockedUntil && user.pinLockedUntil > new Date()) {
            throw new HttpError(
                423, // 423 Locked
                `Too many wrong PINs. Try again after ${user.pinLockedUntil.toISOString()}.`,
                "PIN_LOCKED",
            );
        }
        // Not locked, but all 5 slots are taken by checks still in progress (e.g. many requests at once).
        throw new HttpError(429, "Too many PIN checks at once. Try again in a moment.", "PIN_BUSY"); // 429 Too Many Requests
    }

    // STEP 2: Check the PIN (bcrypt, ~250 ms).
    if (await verifySecret(pin, row.pin_hash)) {
        await prisma.user.update({ where: { id: userId }, data: { pinFailedAttempts: 0 } });
        return; // correct
    }

    // STEP 3: Wrong PIN. The attempt we reserved stays counted. On the 5th, lock for 15 minutes.
    await audit({ action: "auth.pin_failed", userId, details: { attempt: row.attempts }, ip });

    if (row.attempts >= MAX_PIN_ATTEMPTS) {
        const lockedUntil = new Date(Date.now() + PIN_LOCK_MINUTES * 60 * 1000);
        await prisma.user.update({
            where: { id: userId },
            data: { pinLockedUntil: lockedUntil, pinFailedAttempts: 0 }, // counter restarts after the lock ends
        });
        await audit({ action: "auth.pin_locked", userId, details: { lockedUntil: lockedUntil.toISOString() }, ip });
        throw new HttpError(423, `Too many wrong PINs. Try again after ${lockedUntil.toISOString()}.`, "PIN_LOCKED");
    }

    const left = MAX_PIN_ATTEMPTS - row.attempts;
    throw new HttpError(403, `Incorrect PIN. ${left} attempt${left === 1 ? "" : "s"} left.`, "PIN_INCORRECT");
}