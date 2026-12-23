import { addDays, atMinute, dayKey, minuteOfDay, weekdayOf } from "../time";
import type { Recurrence } from "../types";

/** Next due date after completing a recurring task. Always in the future, so a long gap doesn't spawn a backlog. */
export function nextDue(dueAt: string | null, recurrence: Recurrence, now: Date, tz: string): string | null {
  if (recurrence === "none") return null;
  const base = dueAt ?? now.toISOString();
  const minute = dueAt ? minuteOfDay(dueAt, tz) : 17 * 60;
  const today = dayKey(now, tz);
  const anchorDay = Number(dayKey(base, tz).slice(8, 10));
  let day = dayKey(base, tz);
  do {
    if (recurrence === "daily") day = addDays(day, 1);
    else if (recurrence === "weekly") day = addDays(day, 7);
    else if (recurrence === "weekdays") {
      do day = addDays(day, 1);
      while ([0, 6].includes(weekdayOf(day)));
    } else day = nextMonth(day, anchorDay);
  } while (day <= today);
  return atMinute(day, minute, tz).toISOString();
}

function nextMonth(day: string, anchor: number): string {
  const [y, m] = day.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // last day of the following month
  return new Date(Date.UTC(y, m, Math.min(anchor, last))).toISOString().slice(0, 10);
}
