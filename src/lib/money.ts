import { z } from "zod";
import { Prisma } from "../generated/prisma/client.js";

const Decimal = Prisma.Decimal;

// Accepts "50", "50.5", "50.50" or the JSON numbers 50 / 50.5.
// Rejects more than 2 decimals, negatives, "1e3", and float artefacts like 0.30000000000000004.
// Output is ALWAYS a string with exactly 2 decimals: "50.50". Money never becomes a JS float.
export function amountSchema(min: string, max: string) {
    return z
        .union([z.string(), z.number()])
        .transform((v) => String(v).trim())
        .pipe(z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, "must be a positive amount with at most 2 decimal places"))
        .transform((v) => new Decimal(v).toFixed(2))
        .refine((v) => new Decimal(v).gte(min) && new Decimal(v).lte(max), `must be between RM${min} and RM${max}`);
}

// Decimal -> "1234.50" for JSON responses.
export function formatMoney(value: Prisma.Decimal): string {
    return value.toFixed(2);
}