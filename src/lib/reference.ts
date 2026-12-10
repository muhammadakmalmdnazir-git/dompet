import { randomInt } from "node:crypto";
import { APP_TIME_ZONE } from "./constants.js";

// No 0/O or 1/I/L: easy to read out to customer support without mistakes.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

// e.g. "DMP-20261210-7Q4K9X2M". 31^8 ≈ 850 billion combinations per day;
// the UNIQUE constraint on transactions.reference catches the (astronomically rare) clash.
export function generateReference(now: Date = new Date()): string {
    // "en-CA" formats dates as YYYY-MM-DD; we use Malaysia's date, not UTC's.
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE }).format(now).replaceAll("-", "");
    let random = "";
    for (let i = 0; i < 8; i++) random += ALPHABET[randomInt(ALPHABET.length)];
    return `DMP-${date}-${random}`;
}