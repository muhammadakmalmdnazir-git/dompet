import { Router } from "express";
import { currentUser, requireAdmin, requireAuth } from "../../middleware/auth.js";
import {
  freezeBodySchema,
  listAuditLogsQuerySchema,
  listTransactionsQuerySchema,
  listUsersQuerySchema,
  userIdParamSchema,
} from "./admin.schemas.js";
import { getSummary, listAllTransactions, listAuditLogs, listUsers, setUserStatus } from "./admin.service.js";

export const adminRouter = Router();

// Order matters: requireAuth sets req.user, then requireAdmin checks req.user.role.
adminRouter.use(requireAuth, requireAdmin);

// GET /admin/summary
adminRouter.get("/summary", async (_req, res) => {
  res.json(await getSummary());
});

// GET /admin/users?search=alice&status=FROZEN&role=USER&page=1&limit=20
adminRouter.get("/users", async (req, res) => {
  res.json(await listUsers(listUsersQuerySchema.parse(req.query)));
});

// POST /admin/users/:id/freeze     body: { "reason": "Suspicious activity" }
adminRouter.post("/users/:id/freeze", async (req, res) => {
  const { id } = userIdParamSchema.parse(req.params);
  const { reason } = freezeBodySchema.parse(req.body);
  res.json({ user: await setUserStatus(currentUser(req).id, id, "FROZEN", reason, req.ip) });
});

// POST /admin/users/:id/unfreeze   body: { "reason": "Verified with customer" }
adminRouter.post("/users/:id/unfreeze", async (req, res) => {
  const { id } = userIdParamSchema.parse(req.params);
  const { reason } = freezeBodySchema.parse(req.body);
  res.json({ user: await setUserStatus(currentUser(req).id, id, "ACTIVE", reason, req.ip) });
});

// GET /admin/transactions?type=TRANSFER&status=SUCCESS&from=2026-12-01&to=2026-12-31&search=alice
adminRouter.get("/transactions", async (req, res) => {
  res.json(await listAllTransactions(listTransactionsQuerySchema.parse(req.query)));
});

// GET /admin/audit-logs?action=auth.login_failed&userId=...&from=...&to=...
adminRouter.get("/audit-logs", async (req, res) => {
  res.json(await listAuditLogs(listAuditLogsQuerySchema.parse(req.query)));
});
