import { APP_TIME_ZONE, APP_UTC_OFFSET } from "./constants.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// "2026-12-10" -> the moment that day starts in Malaysia (2026-12-09T16:00:00Z).
export function startOfDayMYT(date: string): Date {
  return new Date(`${date}T00:00:00${APP_UTC_OFFSET}`);
}

// "2026-12-10" -> the moment the NEXT day starts. Used as an exclusive upper bound ("before").
export function startOfNextDayMYT(date: string): Date {
  return new Date(startOfDayMYT(date).getTime() + DAY_MS);
}

// Today's date in Malaysia as "YYYY-MM-DD" ("en-CA" formats dates that way).
export function todayMYT(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE }).format(now);
}
