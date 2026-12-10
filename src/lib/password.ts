import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
// Cost factor: bcrypt runs 2^12 rounds. ~250 ms per hash — slow on purpose,
// so an attacker who steals the DB can only try a few guesses per second.
// In tests we use the minimum cost (4): hashing ~250x faster, so the test suite stays quick.
// Never lower it outside tests.
const BCRYPT_COST = env.NODE_ENV === "test" ? 4 : 12;

export function hashSecret(plain: string): Promise<string> {
    return bcrypt.hash(plain, BCRYPT_COST);
}

export function verifySecret(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
}

// A real bcrypt hash of a random value, used when a login email doesn't exist.
// We still run compare() against it, so "unknown email" takes as long as
// "wrong password" — an attacker can't tell them apart by timing the response.
export const DUMMY_HASH = bcrypt.hashSync(crypto.randomUUID(), BCRYPT_COST);