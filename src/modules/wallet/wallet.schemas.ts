import { z } from "zod";
import { APP_UTC_OFFSET } from "../../lib/constants.js";
import { amountSchema } from "../../lib/money.js";

export const topUpSchema = z.object({
    amount: amountSchema("1.00", "5000.00"),
    paymentMethod: z.enum(["FPX", "CARD"]).default("FPX"),
});

// "2026-12-10" -> the moment that day starts in Malaysia.
const startOfDayMYT = (date: string) => new Date(`${date}T00:00:00${APP_UTC_OFFSET}`);

export const listTransactionsQuerySchema = z
    .object({
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
        type: z.enum(["TOPUP", "TRANSFER", "WITHDRAW"]).optional(),
        from: z.iso.date().optional(), // YYYY-MM-DD, inclusive
        to: z.iso.date().optional(), // YYYY-MM-DD, inclusive
    })
    .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "from must be on or before to", path: ["from"] })
    .transform((q) => ({
        page: q.page,
        limit: q.limit,
        type: q.type,
        createdFrom: q.from ? startOfDayMYT(q.from) : undefined,
        // "to" is inclusive, so the filter is "before the START of the NEXT day".
        createdBefore: q.to ? new Date(startOfDayMYT(q.to).getTime() + 24 * 60 * 60 * 1000) : undefined,
    }));

export const referenceParamSchema = z.object({
    reference: z.string().regex(/^DMP-\d{8}-[2-9A-HJ-NP-Z]{8}$/, "invalid transaction reference"),
});


export const transferSchema = z.object({
    // Recipient: an email address, or a Malaysian mobile number in any common format.
    to: z.string().trim().min(1, "is required").max(254),
    amount: amountSchema("1.00", "5000.00"),
    pin: z.string().regex(/^\d{6}$/, "PIN must be exactly 6 digits"),
    description: z.string().trim().max(140).optional(),
});