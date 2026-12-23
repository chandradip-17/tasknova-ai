import { addDays, atMinute, dayKey, weekdayOf } from "./time";
import type { Priority } from "./types";

export interface QuickTask { title: string; due_at: string | null; priority: Priority | null; tags: string[]; estimate_minutes: number | null }

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** "Email Sam tomorrow 3pm !high #admin 20m" → a structured task. Words it doesn't recognise stay in the title. */
export function parseQuickTask(input: string, now: Date, tz: string, endOfDay = 1020): QuickTask {
  let rest = ` ${input} `;
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(rest);
    if (m) rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
    return m;
  };

  const tags: string[] = [];
  for (let m = take(/\s#([\p{L}\p{N}_-]{1,30})(?=\s)/u); m; m = take(/\s#([\p{L}\p{N}_-]{1,30})(?=\s)/u)) tags.push(m[1]!.toLowerCase());
  const priority = (take(/\s!(critical|high|medium|low)(?=\s)/i)?.[1]?.toLowerCase() as Priority | undefined) ?? null;

  const length = take(/\s(?:for\s+)?(\d{1,3}(?:\.\d)?)\s?(m|min|mins|minutes|h|hr|hrs|hours?)(?=\s)/i);
  const estimate = length ? Math.round(Number(length[1]) * (length[2]!.toLowerCase().startsWith("h") ? 60 : 1)) : null;

  const today = dayKey(now, tz);
  let day: string | null = null;
  const relative = take(/\s(?:by\s+|on\s+)?(today|tonight|tomorrow|tmrw)(?=\s)/i)?.[1]?.toLowerCase();
  if (relative) day = relative === "today" || relative === "tonight" ? today : addDays(today, 1);
  const inDays = !day && take(/\sin\s+(\d{1,3})\s+(day|week)s?(?=\s)/i);
  if (inDays) day = addDays(today, Number(inDays[1]) * (inDays[2]!.toLowerCase() === "week" ? 7 : 1));
  const named = !day && take(/\s(?:by\s+|on\s+|next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?=\s)/i);
  if (named) day = addDays(today, (DAYS.indexOf(named[1]!.toLowerCase()) - weekdayOf(today) + 7) % 7 || 7);

  let minute: number | null = null;
  const clock = take(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s?(am|pm)(?=\s)/i) ?? take(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/);
  if (clock) {
    let hour = Number(clock[1]);
    const half = clock[3]?.toLowerCase();
    if (half) hour = (hour % 12) + (half === "pm" ? 12 : 0);
    if (hour < 24) minute = hour * 60 + Number(clock[2] ?? 0);
  }
  if (relative === "tonight") minute ??= 20 * 60;
  if (minute !== null && !day) day = atMinute(today, minute, tz) > now ? today : addDays(today, 1);

  return {
    title: rest.replace(/\s+/g, " ").trim(),
    due_at: day ? atMinute(day, minute ?? Math.min(endOfDay, 1439), tz).toISOString() : null,
    priority, tags: [...new Set(tags)],
    estimate_minutes: estimate && estimate >= 5 && estimate <= 2400 ? estimate : null,
  };
}

/** For <input type="datetime-local">, in the user's zone rather than the device's. */
export function toLocalInput(iso: string | null, tz: string): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return parts.replace(" ", "T");
}

export function fromLocalInput(value: string, tz: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(value);
  return m ? atMinute(m[1]!, Number(m[2]) * 60 + Number(m[3]), tz).toISOString() : null;
}
