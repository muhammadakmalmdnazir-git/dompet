import { z } from 'zod'

// "50", "50.5", "50.50" -> valid. Kept as a STRING all the way to the API (never a float).
// The API checks the same rules again; this is just for instant feedback.
export function amountField(min: number, max: number) {
    return z
        .string()
        .trim()
        .regex(/^\d{1,7}(\.\d{1,2})?$/, 'Enter an amount like 50 or 50.25')
        .refine((v) => Number(v) >= min && Number(v) <= max, `Between RM${min} and RM${max.toLocaleString('en-MY')}`)
}

export const pinField = z.string().regex(/^\d{6}$/, 'Enter your 6-digit PIN')