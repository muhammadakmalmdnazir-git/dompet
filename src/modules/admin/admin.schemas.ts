import { z } from "zod";
import { dateRangeFields, paginationFields } from "../../lib/pagination.js";

const fromBeforeTo = (q: { from?: string | undefined; to?: string | undefined }) => !q.from || !q.to || q.from <= q.to;
const fromBeforeToError = { message: "from must be on or before to", path: ["from"] };

export const listUsersQuerySchema = z.object({
  ...paginationFields,
  search: z.string().trim().min(1).max(100).optional(), // name, email or phone
  status: z.enum(["ACTIVE", "FROZEN"]).optional(),
  role: z.enum(["USER", "ADMIN"]).optional(),
});

export const listTransactionsQuerySchema = z
  .object({
    ...paginationFields,
    ...dateRangeFields,
    type: z.enum(["TOPUP", "TRANSFER", "WITHDRAW", "REFUND"]).optional(),
    status: z.enum(["PENDING", "SUCCESS", "FAILED"]).optional(),
    search: z.string().trim().min(1).max(100).optional(), // a reference, or part of a user's email
  })
  .refine(fromBeforeTo, fromBeforeToError);

export const listAuditLogsQuerySchema = z
  .object({
    ...paginationFields,
    ...dateRangeFields,
    action: z.string().trim().min(1).max(50).optional(), // e.g. "auth.login_failed"
    userId: z.uuid().optional(),
  })
  .refine(fromBeforeTo, fromBeforeToError);

export const userIdParamSchema = z.object({ id: z.uuid("invalid user id") });

export const freezeBodySchema = z.object({
  reason: z.string().trim().min(3, "please give a reason (at least 3 characters)").max(200),
});
