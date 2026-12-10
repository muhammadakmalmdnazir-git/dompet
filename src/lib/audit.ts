import { prisma } from "../db.js";
import type { Prisma } from "../generated/prisma/client.js";

// Every action name in one place — a typo becomes a compile error.
export type AuditAction =
    | "auth.register"
    | "auth.login"
    | "auth.login_failed"
    | "wallet.topup"
    | "wallet.topup_failed";

interface AuditEntry {
    action: AuditAction;
    userId?: string | null;
    details?: Prisma.InputJsonValue;
    ip?: string | undefined;
}

// Pass `db` = the transaction client (tx) to write the log inside a transaction,
// so it's saved only if the rest of the transaction succeeds.
export async function audit(entry: AuditEntry, db: Prisma.TransactionClient = prisma): Promise<void> {
    await db.auditLog.create({
        data: {
            action: entry.action,
            userId: entry.userId ?? null,
            details: entry.details,
            ipAddress: entry.ip ?? null,
        },
    });
}