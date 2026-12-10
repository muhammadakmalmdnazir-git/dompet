import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 hour

// What we put inside the token. Keep it minimal: anyone can READ a JWT (it's only signed, not encrypted).
const payloadSchema = z.object({
    sub: z.uuid(), // "subject" = the user id
});

export function signAccessToken(userId: string): string {
    return jwt.sign({}, env.JWT_SECRET, {
        algorithm: "HS256",
        subject: userId,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });
}

// Returns the user id if the token is genuine and not expired, otherwise null.
export function verifyAccessToken(token: string): string | null {
    try {
        // algorithms: ["HS256"] — only accept the algorithm we sign with.
        // Without it, a forged token claiming `"alg": "none"` style tricks could slip through.
        const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
        const payload = payloadSchema.safeParse(decoded);
        return payload.success ? payload.data.sub : null;
    } catch {
        return null; // bad signature, expired, malformed...
    }
}