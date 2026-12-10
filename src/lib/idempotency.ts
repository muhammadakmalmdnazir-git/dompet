import { createHash } from "node:crypto";
import type { Request } from "express";
import { z } from "zod";

// Clients usually send a UUID. We allow any 8-100 chars of letters, digits, "-" and "_".
const keySchema = z
    .string({ error: "Idempotency-Key header is required" })
    .regex(/^[A-Za-z0-9_-]{8,100}$/, "Idempotency-Key must be 8-100 characters: letters, digits, - or _");

export function getIdempotencyKey(req: Request): string {
    const result = keySchema.safeParse(req.get("Idempotency-Key"));
    if (!result.success) {
        // Re-throw as a ZodError on the "Idempotency-Key" field so the error handler formats it.
        throw new z.ZodError(result.error.issues.map((i) => ({ ...i, path: ["Idempotency-Key"] })));
    }
    return result.data;
}

// SHA-256 fingerprint of the (already validated) request.
// Same key + different fingerprint = the client reused a key for a different request -> reject.
export function hashRequest(payload: Record<string, string>): string {
    // Sort keys so {a,b} and {b,a} give the same hash.
    const canonical = JSON.stringify(Object.fromEntries(Object.entries(payload).sort()));
    return createHash("sha256").update(canonical).digest("hex");
}