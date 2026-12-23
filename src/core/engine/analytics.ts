import { addDays, dayKey, daysBetween, formatMinutes, HOUR, minuteOfDay, range, weekdayOf, weekStart } from "../time";
import type { FocusSession, Snapshot, Task } from "../types";
import { isOpen, isOverdue } from "./priority";

/** Every number here is computed from stored rows. Insights carry a minimum sample so small data never becomes a claim. */
export interface DayPoint { day: string; completed: number; focusMinutes: number }
export interface WeekPoint { week: string; completed: number; focusMinutes: number; overdue: number }

export interface Insight { id: string; tone: "good" | "neutral" | "attention"; text: string }

export interface Analytics {
  completed: number;
  pending: number;
  overdue: number;
  completionRate: number | null;
  focusMinutes: number;
  focusSessions: number;
  avgCompletionHours: number | null;
  onTimeRate: number | null;
  streak: Streak;
  thisWeek: { completed: number; focusMinutes: number };
  lastWeek: { completed: number; focusMinutes: number };
  /** Percent change against the same number of days last week; null when last week was empty. */
  weekChange: number | null;
  days: DayPoint[];
  weeks: WeekPoint[];
  byHour: number[];
  byTag: { tag: string; completed: number }[];
  insights: Insight[];
}

export interface Streak { current: number; best: number; activeToday: boolean }

export type AnalyticsInput = Pick<Snapshot, "tasks" | "focus_sessions"> & { now: Date; tz: string; workingDays: number[] };

const MIN_SAMPLE = 5;
const sessionMinutes = (s: FocusSession) => s.actual_seconds / 60;
export const isDone = (t: Task) => t.completed_at !== null;

/**
 * Days with a finished task or focus session. Days the user doesn't work are
 * bridged, not required: a streak should never ask someone to give up a weekend.
 */
export function computeStreak(active: Set<string>, today: string, workingDays: number[]): Streak {
  const rest = (d: string) => workingDays.length > 0 && !workingDays.includes(weekdayOf(d));
  let current = 0;
  let day = active.has(today) ? today : addDays(today, -1);
  for (let i = 0; i < 1000; i++, day = addDays(day, -1)) {
    if (active.has(day)) current++;
    else if (!rest(day)) break;
  }
  let best = 0;
  if (active.size) {
    const first = [...active].sort()[0]!;
    let run = 0;
    for (let d = first; d <= today; d = addDays(d, 1)) {
      if (active.has(d)) best = Math.max(best, ++run);
      else if (!rest(d)) run = 0;
    }
  }
  return { current, best: Math.max(best, current), activeToday: active.has(today) };
}

export function activeDays(input: Pick<AnalyticsInput, "tasks" | "focus_sessions" | "tz">): Set<string> {
  const days = new Set<string>();
  for (const t of input.tasks) if (t.completed_at) days.add(dayKey(t.completed_at, input.tz));
  for (const s of input.focus_sessions) if (s.status === "completed") days.add(dayKey(s.ended_at, input.tz));
  return days;
}

export function analyse(input: AnalyticsInput): Analytics {
  const { now, tz } = input;
  const today = dayKey(now, tz);
  const done = input.tasks.filter(isDone);
  const open = input.tasks.filter(isOpen);
  const overdue = open.filter((t) => isOverdue(t, now)).length;

  const completedOn = tally(done, (t) => dayKey(t.completed_at!, tz), () => 1);
  const focusOn = tally(input.focus_sessions, (s) => dayKey(s.ended_at, tz), sessionMinutes);
  const point = (day: string): DayPoint => ({ day, completed: completedOn.get(day) ?? 0, focusMinutes: Math.round(focusOn.get(day) ?? 0) });

  const monday = weekStart(today);
  const elapsed = daysBetween(monday, today) + 1;
  const sum = (days: string[]) => days.map(point).reduce((a, p) => ({ completed: a.completed + p.completed, focusMinutes: a.focusMinutes + p.focusMinutes }), { completed: 0, focusMinutes: 0 });
  const thisWeek = sum(range(monday, elapsed));
  const lastWeek = sum(range(addDays(monday, -7), elapsed));
  const weekChange = lastWeek.completed ? Math.round(((thisWeek.completed - lastWeek.completed) / lastWeek.completed) * 100) : null;

  const weeks = Array.from({ length: 8 }, (_, i) => addDays(monday, (i - 7) * 7)).map((week) => {
    const total = sum(range(week, 7));
    const end = addDays(week, 7);
    // A task counts as overdue in the week its deadline passed unmet.
    const late = input.tasks.filter((t) => {
      if (!t.due_at || t.status === "archived" || Date.parse(t.due_at) > now.getTime()) return false;
      const d = dayKey(t.due_at, tz);
      return d >= week && d < end && (!t.completed_at || t.completed_at > t.due_at);
    }).length;
    return { week, ...total, overdue: late };
  });

  const byHour = Array.from({ length: 24 }, () => 0);
  for (const t of done) byHour[Math.floor(minuteOfDay(t.completed_at!, tz) / 60)]!++;

  const tags = new Map<string, number>();
  for (const t of done) for (const tag of t.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);

  const withDue = done.filter((t) => t.due_at);
  const onTime = withDue.filter((t) => t.completed_at! <= t.due_at!).length;
  const decided = done.length + open.length;

  const result: Omit<Analytics, "insights"> = {
    completed: done.length,
    pending: open.length,
    overdue,
    completionRate: decided ? Math.round((done.length / decided) * 100) : null,
    focusMinutes: Math.round(input.focus_sessions.reduce((n, s) => n + sessionMinutes(s), 0)),
    focusSessions: input.focus_sessions.filter((s) => s.status === "completed").length,
    avgCompletionHours: done.length ? Math.round((done.reduce((n, t) => n + Math.max(0, Date.parse(t.completed_at!) - Date.parse(t.created_at)), 0) / done.length / HOUR) * 10) / 10 : null,
    onTimeRate: withDue.length ? Math.round((onTime / withDue.length) * 100) : null,
    streak: computeStreak(activeDays(input), today, input.workingDays),
    thisWeek,
    lastWeek,
    weekChange,
    days: range(addDays(today, -29), 30).map(point),
    weeks,
    byHour,
    byTag: [...tags].map(([tag, completed]) => ({ tag, completed })).sort((a, b) => b.completed - a.completed || a.tag.localeCompare(b.tag)).slice(0, 6),
  };
  return { ...result, insights: insightsFrom(result, input, withDue.length) };
}

function insightsFrom(a: Omit<Analytics, "insights">, input: AnalyticsInput, dueSample: number): Insight[] {
  const out: Insight[] = [];
  if (a.weekChange !== null && a.lastWeek.completed + a.thisWeek.completed >= MIN_SAMPLE) {
    const pct = Math.abs(a.weekChange);
    if (a.weekChange > 0) out.push({ id: "week", tone: "good", text: `You completed ${pct}% more tasks this week than by this point last week (${a.thisWeek.completed} against ${a.lastWeek.completed}).` });
    else if (a.weekChange < 0) out.push({ id: "week", tone: "neutral", text: `You completed ${pct}% fewer tasks than by this point last week (${a.thisWeek.completed} against ${a.lastWeek.completed}).` });
    else out.push({ id: "week", tone: "neutral", text: `You're level with this point last week at ${a.thisWeek.completed} completed.` });
  }
  if (a.completed >= MIN_SAMPLE * 2) {
    const windows = a.byHour.map((_, h) => ({ h, n: a.byHour[h]! + (a.byHour[h + 1] ?? 0) + (a.byHour[h + 2] ?? 0) })).slice(0, 22);
    const best = windows.reduce((x, y) => (y.n > x.n ? y : x));
    const share = Math.round((best.n / a.completed) * 100);
    if (share >= 30) out.push({ id: "hours", tone: "good", text: `${share}% of your tasks get finished between ${best.h}:00 and ${best.h + 3}:00. Protect that window for work that matters.` });
  }
  if (a.onTimeRate !== null && dueSample >= MIN_SAMPLE) {
    out.push(a.onTimeRate >= 75
      ? { id: "ontime", tone: "good", text: `${a.onTimeRate}% of your tasks with deadlines were finished on time.` }
      : { id: "ontime", tone: "attention", text: `${a.onTimeRate}% of your tasks with deadlines were finished on time. Setting dates a day or two later may match reality better.` });
  }
  // Estimate accuracy: only finished tasks that were actually timed.
  const timed = new Map<string, number>();
  for (const s of input.focus_sessions) if (s.task_id) timed.set(s.task_id, (timed.get(s.task_id) ?? 0) + sessionMinutes(s));
  const measured = input.tasks.filter((t) => isDone(t) && (timed.get(t.id) ?? 0) >= 5);
  if (measured.length >= MIN_SAMPLE) {
    const actual = measured.reduce((n, t) => n + timed.get(t.id)!, 0);
    const planned = measured.reduce((n, t) => n + t.estimate_minutes, 0);
    const drift = Math.round((actual / planned - 1) * 100);
    if (Math.abs(drift) >= 15) out.push({ id: "estimates", tone: "neutral", text: `Across ${measured.length} timed tasks, the work took ${Math.abs(drift)}% ${drift > 0 ? "longer" : "less time"} than you estimated.` });
  }
  if (a.thisWeek.focusMinutes >= 30) out.push({ id: "focus", tone: "neutral", text: `${formatMinutes(a.thisWeek.focusMinutes)} of focused work so far this week.` });
  if (a.overdue >= 3) out.push({ id: "overdue", tone: "attention", text: `${a.overdue} open tasks are past their deadline. Task Rescue can suggest realistic new dates.` });
  return out;
}

function tally<T>(rows: T[], key: (row: T) => string, value: (row: T) => number): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(key(r), (out.get(key(r)) ?? 0) + value(r));
  return out;
}

export function goalProgress(goalId: string, tasks: Task[]): { done: number; total: number; percent: number } {
  const mine = tasks.filter((t) => t.goal_id === goalId && (t.status !== "archived" || isDone(t)));
  // Weighted by effort, so ticking off five tiny tasks doesn't read as "half way".
  const total = mine.reduce((n, t) => n + t.estimate_minutes, 0);
  const done = mine.filter(isDone).reduce((n, t) => n + t.estimate_minutes, 0);
  return { done: mine.filter(isDone).length, total: mine.length, percent: total ? Math.round((done / total) * 100) : 0 };
}
