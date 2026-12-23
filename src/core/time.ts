/**
 * Calendar arithmetic in the user's time zone.
 *
 * A "day" is a YYYY-MM-DD key in the user's zone, never a UTC date: a task due
 * at 23:00 in Kolkata is due *today* there even though UTC says otherwise.
 */
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    const options: Intl.DateTimeFormatOptions = {
      hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    };
    try {
      f = new Intl.DateTimeFormat("en-US", { ...options, timeZone: tz });
    } catch {
      f = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
    }
    formatters.set(tz, f);
  }
  return f;
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

type Instant = Date | string | number;
const toDate = (i: Instant) => (i instanceof Date ? i : new Date(i));

function parts(i: Instant, tz: string) {
  const out: Record<string, number> = {};
  for (const p of formatter(tz).formatToParts(toDate(i))) if (p.type !== "literal") out[p.type] = Number(p.value);
  return out as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

const pad = (n: number) => String(n).padStart(2, "0");

export function dayKey(i: Instant, tz: string): string {
  const p = parts(i, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Minutes since local midnight. */
export function minuteOfDay(i: Instant, tz: string): number {
  const p = parts(i, tz);
  return p.hour * 60 + p.minute;
}

/** The instant at which the local clock in `tz` shows `minutes` past midnight on `key`. */
export function atMinute(key: string, minutes: number, tz: string): Date {
  const wanted = Date.parse(`${key}T00:00:00Z`) + minutes * MINUTE;
  let guess = wanted;
  // Two passes settle the offset, including across a DST change.
  for (let n = 0; n < 2; n++) {
    const p = parts(guess, tz);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guess += wanted - shown;
  }
  return new Date(guess);
}

export function addDays(key: string, n: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

/** 0 = Sunday … 6 = Saturday */
export const weekdayOf = (key: string): number => new Date(`${key}T00:00:00Z`).getUTCDay();

/** Monday of the week containing `key`. */
export const weekStart = (key: string): string => addDays(key, -((weekdayOf(key) + 6) % 7));

export function range(from: string, days: number): string[] {
  return Array.from({ length: days }, (_, i) => addDays(from, i));
}

export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (!h) return `${rest} min`;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

export function formatClock(i: Instant, tz: string): string {
  const m = minuteOfDay(i, tz);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export const clockFromMinutes = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

export function formatDay(key: string, options: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }): string {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(`${key}T00:00:00Z`));
}

/** "today", "tomorrow", "in 4 days", "2 days ago", or a date further out. */
export function relativeDay(i: Instant, now: Instant, tz: string): string {
  const diff = daysBetween(dayKey(now, tz), dayKey(i, tz));
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  if (diff < 0) return `${-diff} days ago`;
  if (diff < 7) return `in ${diff} days`;
  return `on ${formatDay(dayKey(i, tz), { month: "short", day: "numeric" })}`;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
