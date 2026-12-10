import { Router } from "express";
import { prisma } from "../../db.js";
import { requireAdmin, requireAuth } from "../../middleware/auth.js";

export const adminRouter = Router();

// Order matters: requireAuth sets req.user, then requireAdmin checks req.user.role.
adminRouter.use(requireAuth, requireAdmin);

// ─── GET /admin/audit-logs ── the 50 most recent audit entries ───────────────
adminRouter.get("/audit-logs", async (_req, res) => {
    const logs = await prisma.auditLog.findMany({
        orderBy: { id: "desc" },
        take: 50,
    });
    // BigInt can't be turned into JSON directly, so convert the id to a string.
    res.json(logs.map((log) => ({ ...log, id: log.id.toString() })));
});