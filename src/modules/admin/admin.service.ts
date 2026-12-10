import { prisma } from "../../db.js";
import { Prisma, type TransactionStatus, type TransactionType, type UserStatus, type Role } from "../../generated/prisma/client.js";
import { audit } from "../../lib/audit.js";
import { SYSTEM_WALLET_ID } from "../../lib/constants.js";
import { startOfDayMYT, todayMYT } from "../../lib/dates.js";
import { HttpError } from "../../lib/http-error.js";
import { formatMoney } from "../../lib/money.js";
import { pageArgs, pageMeta, toDateFilter } from "../../lib/pagination.js";

// ═══ Users ════════════════════════════════════════════════════════════════════

const adminUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  status: true,
  pinLockedUntil: true,
  createdAt: true,
  wallet: { select: { balance: true } },
} satisfies Prisma.UserSelect;

type AdminUserRow = Prisma.UserGetPayload<{ select: typeof adminUserSelect }>;

function toAdminUserView(u: AdminUserRow) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone, // admins see the full number
    role: u.role,
    status: u.status,
    balance: u.wallet ? formatMoney(u.wallet.balance) : null,
    pinLocked: u.pinLockedUntil !== null && u.pinLockedUntil > new Date(),
    createdAt: u.createdAt,
  };
}

// "012-345" -> "12345": phones are stored as +60123456789, so drop the local leading 0.
function phoneDigits(search: string): string | null {
  let digits = search.replace(/\D/g, "");
  if (digits.startsWith("60")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  return digits.length >= 3 ? digits : null;
}

interface ListUsersFilters {
  page: number;
  limit: number;
  search?: string | undefined;
  status?: UserStatus | undefined;
  role?: Role | undefined;
}

export async function listUsers(f: ListUsersFilters) {
  const or: Prisma.UserWhereInput[] = [];
  if (f.search) {
    // contains + mode "insensitive" = SQL ILIKE '%search%'
    or.push({ name: { contains: f.search, mode: "insensitive" } }, { email: { contains: f.search, mode: "insensitive" } });
    const digits = phoneDigits(f.search);
    if (digits) or.push({ phone: { contains: digits } });
  }
  const where: Prisma.UserWhereInput = {
    status: f.status,
    role: f.role,
    ...(or.length > 0 && { OR: or }),
  };

  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...pageArgs(f.page, f.limit),
      select: adminUserSelect,
    }),
  ]);
  return { data: rows.map(toAdminUserView), pagination: pageMeta(f.page, f.limit, total) };
}

// ─── Freeze / unfreeze ───────────────────────────────────────────────────────

export async function setUserStatus(
  adminId: string,
  targetId: string,
  newStatus: UserStatus,
  reason: string,
  ip: string | undefined,
) {
  if (targetId === adminId && newStatus === "FROZEN") {
    throw new HttpError(403, "You cannot freeze your own account", "CANNOT_FREEZE_SELF");
  }
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { role: true } });
  if (!target) throw new HttpError(404, "User not found");
  if (target.role === "ADMIN" && newStatus === "FROZEN") {
    throw new HttpError(403, "Admins cannot be frozen", "CANNOT_FREEZE_ADMIN");
  }

  const from: UserStatus = newStatus === "FROZEN" ? "ACTIVE" : "FROZEN";

  return prisma.$transaction(async (tx) => {
    // Change the status ONLY IF it's currently the opposite. Atomic: two admins clicking
    // "freeze" at the same time -> one succeeds, the other gets 409. No double audit entries.
    const changed = await tx.user.updateMany({ where: { id: targetId, status: from }, data: { status: newStatus } });
    if (changed.count === 0) {
      throw new HttpError(
        409,
        newStatus === "FROZEN" ? "User is already frozen" : "User is not frozen",
        newStatus === "FROZEN" ? "ALREADY_FROZEN" : "NOT_FROZEN",
      );
    }
    // userId = WHO did it (the admin); the target goes in details.
    await audit(
      {
        action: newStatus === "FROZEN" ? "admin.user_frozen" : "admin.user_unfrozen",
        userId: adminId,
        details: { targetUserId: targetId, reason },
        ip,
      },
      tx,
    );
    return toAdminUserView(await tx.user.findUniqueOrThrow({ where: { id: targetId }, select: adminUserSelect }));
  });
}

// ═══ Transactions ═════════════════════════════════════════════════════════════

const partySelect = { select: { kind: true, user: { select: { id: true, name: true, email: true } } } } as const;

const adminTransactionSelect = {
  reference: true,
  type: true,
  status: true,
  amount: true,
  currency: true,
  description: true,
  createdAt: true,
  fromWallet: partySelect,
  toWallet: partySelect,
  initiatedBy: { select: { id: true, name: true, email: true } },
  relatedTransaction: { select: { reference: true } },
  refund: { select: { reference: true } },
} satisfies Prisma.TransactionSelect;

type Party = { kind: "USER" | "SYSTEM"; user: { id: string; name: string; email: string } | null };
const toParty = (w: Party) => (w.kind === "SYSTEM" || !w.user ? { name: "SYSTEM" } : w.user);

interface ListTransactionsFilters {
  page: number;
  limit: number;
  type?: TransactionType | undefined;
  status?: TransactionStatus | undefined;
  search?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export async function listAllTransactions(f: ListTransactionsFilters) {
  const emailMatch = (search: string) => ({ user: { email: { contains: search, mode: "insensitive" as const } } });
  const where: Prisma.TransactionWhereInput = {
    type: f.type,
    status: f.status,
    createdAt: toDateFilter(f.from, f.to),
    ...(f.search && {
      OR: [
        { reference: f.search.toUpperCase() },
        { fromWallet: emailMatch(f.search) },
        { toWallet: emailMatch(f.search) },
      ],
    }),
  };

  const [total, rows] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...pageArgs(f.page, f.limit),
      select: adminTransactionSelect,
    }),
  ]);

  return {
    data: rows.map((t) => ({
      reference: t.reference,
      type: t.type,
      status: t.status,
      amount: formatMoney(t.amount),
      currency: t.currency,
      description: t.description,
      from: toParty(t.fromWallet),
      to: toParty(t.toWallet),
      initiatedBy: t.initiatedBy,
      relatedReference: t.relatedTransaction?.reference ?? t.refund?.reference ?? null,
      createdAt: t.createdAt,
    })),
    pagination: pageMeta(f.page, f.limit, total),
  };
}

// ═══ Audit logs ═══════════════════════════════════════════════════════════════

interface ListAuditFilters {
  page: number;
  limit: number;
  action?: string | undefined;
  userId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export async function listAuditLogs(f: ListAuditFilters) {
  const where: Prisma.AuditLogWhereInput = {
    action: f.action,
    userId: f.userId,
    createdAt: toDateFilter(f.from, f.to),
  };
  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { id: "desc" },
      ...pageArgs(f.page, f.limit),
      include: { user: { select: { name: true, email: true } } },
    }),
  ]);
  return {
    // BigInt can't go into JSON directly, so send the id as a string.
    data: rows.map((log) => ({ ...log, id: log.id.toString() })),
    pagination: pageMeta(f.page, f.limit, total),
  };
}

// ═══ Summary ══════════════════════════════════════════════════════════════════

export async function getSummary() {
  const today = todayMYT();
  const startOfToday = startOfDayMYT(today);

  const [usersByStatus, userBalance, systemWallet, todayByType] = await Promise.all([
    prisma.user.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.wallet.aggregate({ where: { kind: "USER" }, _sum: { balance: true } }),
    prisma.wallet.findUniqueOrThrow({ where: { id: SYSTEM_WALLET_ID }, select: { balance: true } }),
    prisma.transaction.groupBy({
      by: ["type", "status"],
      where: { createdAt: { gte: startOfToday } },
      _count: { _all: true },
      _sum: { amount: true },
    }),
  ]);

  const countStatus = (s: UserStatus) => usersByStatus.find((g) => g.status === s)?._count._all ?? 0;
  const totalUserBalance = userBalance._sum.balance ?? new Prisma.Decimal(0);
  const successToday = todayByType.filter((g) => g.status === "SUCCESS");

  return {
    users: {
      total: countStatus("ACTIVE") + countStatus("FROZEN"),
      active: countStatus("ACTIVE"),
      frozen: countStatus("FROZEN"),
    },
    balances: {
      totalUserBalance: formatMoney(totalUserBalance), // money users hold in Dompet
      systemWalletBalance: formatMoney(systemWallet.balance), // always the negative of the above
      booksBalanced: totalUserBalance.plus(systemWallet.balance).isZero(),
    },
    transactionsToday: {
      date: today,
      total: todayByType.reduce((n, g) => n + g._count._all, 0),
      successful: successToday.reduce((n, g) => n + g._count._all, 0),
      // Volume of SUCCESS transactions per type, e.g. { TOPUP: "550.00", TRANSFER: "25.00" }
      volumeByType: Object.fromEntries(
        successToday.map((g) => [g.type, formatMoney(g._sum.amount ?? new Prisma.Decimal(0))]),
      ),
    },
  };
}
