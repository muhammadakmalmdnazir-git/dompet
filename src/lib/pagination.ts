import { z } from "zod";
import { startOfDayMYT, startOfNextDayMYT } from "./dates.js";

// ?page=2&limit=20 — shared by every paginated list.
export const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

// ?from=YYYY-MM-DD&to=YYYY-MM-DD (both inclusive, Malaysia time).
export const dateRangeFields = {
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
};

export function toDateFilter(from?: string, to?: string): { gte?: Date; lt?: Date } {
  return {
    gte: from ? startOfDayMYT(from) : undefined,
    lt: to ? startOfNextDayMYT(to) : undefined, // "to" is inclusive -> before the next day starts
  };
}

// Prisma's skip/take for a page, and the metadata we send back.
export const pageArgs = (page: number, limit: number) => ({ skip: (page - 1) * limit, take: limit });

export const pageMeta = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});
