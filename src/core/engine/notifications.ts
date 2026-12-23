import { dayKey, formatClock, HOUR, minuteOfDay, relativeDay, weekdayOf } from "../time";
import type { FocusSession, Notification, Preferences, ScheduleBlock, Task } from "../types";
import { clip } from "../text";
import { isOpen } from "./priority";

export type NotificationDraft = Pick<Notification, "kind" | "title" | "body" | "href" | "dedupe_key">;

/** Pure: the same state always yields the same keys, so repeated runs (page load, cron) never duplicate. */
export function buildNotifications(input: { now: Date; prefs: Preferences; tasks: Task[]; blocks: ScheduleBlock[]; sessions: FocusSession[] }): NotificationDraft[] {
  const { now, prefs, tasks } = input;
  const tz = prefs.timezone;
  const today = dayKey(now, tz);
  const out: NotificationDraft[] = [];
  const due = tasks.filter((t) => isOpen(t) && t.due_at);

  if (prefs.notify_deadlines) {
    for (const t of due) {
      const left = Date.parse(t.due_at!) - now.getTime();
      if (left > 0 && left <= 24 * HOUR)
        out.push({ kind: "deadline", title: clip(t.title, 200), body: `Due ${relativeDay(t.due_at!, now, tz)} at ${formatClock(t.due_at!, tz)}.`, href: `/app/tasks?task=${t.id}`, dedupe_key: `deadline:${t.id}:${t.due_at}` });
    }
  }
  if (prefs.notify_overdue) {
    const late = due.filter((t) => Date.parse(t.due_at!) < now.getTime());
    // More than three separate alerts is nagging, so they collapse into one a day.
    if (late.length > 3) out.push({ kind: "overdue", title: `${late.length} tasks are past their deadline`, body: "Task Rescue can suggest dates that fit your week.", href: "/app/planner", dedupe_key: `overdue:${today}` });
    else for (const t of late) out.push({ kind: "overdue", title: clip(t.title, 200), body: `Was due ${relativeDay(t.due_at!, now, tz)}. Finish it, move it or let it go.`, href: `/app/tasks?task=${t.id}`, dedupe_key: `overdue:${t.id}:${t.due_at}` });
  }

  const minute = minuteOfDay(now, tz);
  const working = prefs.working_days.includes(weekdayOf(today)) && minute < prefs.work_end_min;
  const todaysBlocks = input.blocks.filter((b) => dayKey(b.starts_at, tz) === today);
  if (prefs.notify_daily_plan && working && !todaysBlocks.length && tasks.some(isOpen))
    out.push({ kind: "daily_plan", title: "Plan your day", body: "Nothing is scheduled yet. NOVA can fit your top tasks into your free time.", href: "/app/planner", dedupe_key: `plan:${today}` });

  if (prefs.notify_focus && working && todaysBlocks.some((b) => b.kind === "task" && Date.parse(b.starts_at) <= now.getTime()) && !input.sessions.some((s) => dayKey(s.ended_at, tz) === today))
    out.push({ kind: "focus", title: "Your first block has started", body: "Start a focus session to get going.", href: "/app/focus", dedupe_key: `focus:${today}` });
  return out;
}
