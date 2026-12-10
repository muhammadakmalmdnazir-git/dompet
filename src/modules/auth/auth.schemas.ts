import { z } from "zod";

// ─── Malaysian mobile numbers ────────────────────────────────────────────────
// Accepts 012-345 6789, 0123456789, +60 12-345 6789, 60123456789, 011-1234 5678 ...
// and normalises all of them to E.164: +60123456789.
// Mobile prefixes: 010, 012, 013, 014, 016, 017, 018, 019 + 7 digits; 011 + 8 digits.
export function normaliseMalaysianMobile(raw: string): string | null {
    let digits = raw.replace(/[\s\-()]/g, ""); // remove spaces, dashes, brackets
    if (digits.startsWith("+60")) digits = digits.slice(3);
    else if (digits.startsWith("60")) digits = digits.slice(2);
    else if (digits.startsWith("0")) digits = digits.slice(1);
    else return null;

    return /^1(?:[02-46-9]\d{7}|1\d{8})$/.test(digits) ? `+60${digits}` : null;
}

const phoneSchema = z.string().transform((value, ctx) => {
    const normalised = normaliseMalaysianMobile(value);
    if (!normalised) {
        ctx.addIssue({ code: "custom", message: "must be a valid Malaysian mobile number, e.g. 012-345 6789" });
        return z.NEVER; // tells Zod "validation failed, there is no output value"
    }
    return normalised;
});

// ─── Shared fields ───────────────────────────────────────────────────────────
// Emails are compared case-insensitively, so store them lower-cased.
const emailSchema = z.string().trim().toLowerCase().pipe(z.email("must be a valid email").max(254));

// bcrypt only uses the first 72 BYTES of a password and silently ignores the rest,
// so longer passwords would give a false sense of security. Reject them instead.
const fitsBcrypt = (s: string) => Buffer.byteLength(s, "utf8") <= 72;

// ─── Request bodies ──────────────────────────────────────────────────────────
export const registerSchema = z.object({
    name: z.string().trim().min(2).max(100),
    email: emailSchema,
    phone: phoneSchema.optional(),
    password: z
        .string()
        .min(8, "must be at least 8 characters")
        .refine(fitsBcrypt, "must be at most 72 bytes")
        .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "must contain at least one letter and one number"),
});

export const loginSchema = z.object({
    email: emailSchema,
    password: z.string().min(1, "is required").refine(fitsBcrypt, "must be at most 72 bytes"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;


// ─── Transaction PIN ─────────────────────────────────────────────────────────
// True for 000000, 111111, 123456, 987654 ... — the first PINs an attacker tries.
function isWeakPin(pin: string): boolean {
    const d = [...pin].map(Number);
    const steps = d.slice(1).map((digit, i) => digit - d[i]!);
    return steps.every((s) => s === 0) || steps.every((s) => s === 1) || steps.every((s) => s === -1);
}

export const pinSchema = z.string().regex(/^\d{6}$/, "PIN must be exactly 6 digits");

export const setPinSchema = z.object({
    pin: pinSchema.refine((p) => !isWeakPin(p), "PIN is too easy to guess (no 000000, 123456, 654321...)"),
    password: z.string().min(1, "is required").refine(fitsBcrypt, "must be at most 72 bytes"),
});