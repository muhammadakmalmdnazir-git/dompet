import type { NextFunction, Request, Response } from "express";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http-error.js";
import { verifyAccessToken } from "../lib/jwt.js";

// requireAuth: only lets the request through with a valid "Authorization: Bearer <token>" header.
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const header = req.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
    if (!token) throw new HttpError(401, "Missing or invalid Authorization header");

    const userId = verifyAccessToken(token);
    if (!userId) throw new HttpError(401, "Invalid or expired token");

    // Load the user fresh from the DB on every request, so that freezing an account
    // (or removing admin rights) takes effect immediately — not when the token expires.
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, status: true },
    });
    if (!user) throw new HttpError(401, "Invalid or expired token");
    if (user.status === "FROZEN") throw new HttpError(403, "Account is frozen");

    req.user = user;
    next();
}

// requireAdmin: use AFTER requireAuth. 403 = "we know who you are, but you're not allowed".
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
    if (req.user?.role !== "ADMIN") throw new HttpError(403, "Admin access required");
    next();
}

// Small helper for protected routes: returns req.user, or throws if requireAuth wasn't used.
export function currentUser(req: Request): NonNullable<Request["user"]> {
    if (!req.user) throw new HttpError(401, "Not authenticated");
    return req.user;
}