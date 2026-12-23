import { addDays, atMinute, dayKey, formatMinutes, minuteOfDay, weekdayOf } from "../time";
import type { CalendarEvent, Preferences, Task, TaskDependency } from "../types";
import { freeSlots, slotMinutes } from "./planner";
import { isOpen, scoreTask } from "./priority";

/**
 * Smart Task Rescue: walks the coming days in deadline order, checks whether the
 * promised work physically fits, and when it doesn't, proposes the least harmful
 * deadline moves. Nothing here writes; each proposal needs the user's approval.
 */
export interface RescueProposal {
  task_id: string;
  title: string;
  from: string;
  to: string;
  reason: string;
}

export interface RescueReport {
  atRisk: { task_id: string; title: string; due_at: string; shortBy: number }[];
  proposals: RescueProposal[];
  /** Work due in the horizon and the time realistically free for it, in minutes. */
  demand: number;
  capacity: number;
}

interface RescueInput {
  now: Date;
  prefs: Pick<Preferences, "work_start_min" | "work_end_min" | "working_days" | "timezone">;
  tasks: Task[];
  dependencies: TaskDependency[];
  events: Pick<CalendarEvent, "starts_at" | "ends_at">[];
}

/** People don't execute planned work for every free minute; 70% is a realistic ceiling. */
export const REALISTIC = 0.7;
const HORIZON_DAYS = 14;
const SEARCH_DAYS = 60;

export function analyseRescue(input: RescueInput): RescueReport {
  const { now, prefs } = input;
  const tz = prefs.timezone;
  const today = dayKey(now, tz);
  const horizonEnd = addDays(today, HORIZON_DAYS);

  const cumulative: number[] = [];
  let running = 0;
  for (let i = 0; i <= SEARCH_DAYS; i++) {
    const day = addDays(today, i);
    if (prefs.working_days.includes(weekdayOf(day))) running += slotMinutes(freeSlots({ day, now, prefs, events: input.events })) * REALISTIC;
    cumulative.push(running);
  }

  const due = input.tasks
    .filter((t) => isOpen(t) && t.due_at !== null && dayKey(t.due_at, tz) <= horizonEnd)
    .sort((a, b) => a.due_at!.localeCompare(b.due_at!) || a.id.localeCompare(b.id));
  const ctx = { now, tz, tasks: input.tasks, dependencies: input.dependencies };
  const score = new Map(due.map((t) => [t.id, scoreTask(t, ctx).score]));

  // Deadline offsets in days from today; overdue work wants to be done today.
  const offset = new Map(due.map((t) => [t.id, Math.max(0, dayOffset(today, dayKey(t.due_at!, tz)))]));
  const overdue = new Set(due.filter((t) => Date.parse(t.due_at!) < now.getTime()).map((t) => t.id));

  const load = (upTo: number) => due.reduce((n, t) => (offset.get(t.id)! <= upTo ? n + t.estimate_minutes : n), 0);
  const firstOverload = () => {
    for (let d = 0; d <= SEARCH_DAYS; d++) if (load(d) > cumulative[d]! + 0.5) return d;
    return -1;
  };

  const atRisk: RescueReport["atRisk"] = [];
  let sum = 0;
  for (const t of due) {
    sum += t.estimate_minutes;
    const short = sum - cumulative[offset.get(t.id)!]!;
    if (short > 0.5) atRisk.push({ task_id: t.id, title: t.title, due_at: t.due_at!, shortBy: Math.ceil(short) });
  }

  const moved = new Set<string>();
  for (let guard = 0; guard < due.length; guard++) {
    const day = firstOverload();
    if (day < 0) break;
    // Give way in this order: least important first; critical work only when nothing else is left.
    const candidates = due
      .filter((t) => offset.get(t.id)! <= day && !moved.has(t.id))
      .sort((a, b) => Number(a.priority === "critical") - Number(b.priority === "critical") || score.get(a.id)! - score.get(b.id)!);
    const excess = load(day) - cumulative[day]!;
    // Prefer a single move that clears the overload to several small ones.
    const nonCritical = candidates.filter((t) => t.priority !== "critical");
    const pick = nonCritical.slice(0, 3).find((t) => t.estimate_minutes >= excess) ?? candidates[0];
    if (!pick) break;
    moved.add(pick.id);
    offset.set(pick.id, SEARCH_DAYS + 1);
    let target = -1;
    for (let d = day + 1; d <= SEARCH_DAYS; d++) {
      if (!prefs.working_days.includes(weekdayOf(addDays(today, d)))) continue;
      let fits = true;
      for (let e = d; e <= SEARCH_DAYS && fits; e++) fits = load(e) + pick.estimate_minutes <= cumulative[e]! + 0.5;
      if (fits) { target = d; break; }
    }
    if (target < 0) continue;
    offset.set(pick.id, target);
  }

  const proposals: RescueProposal[] = [];
  for (const t of due) {
    const target = offset.get(t.id)!;
    if (target > SEARCH_DAYS) continue;
    const wasMoved = moved.has(t.id);
    // Overdue work that still fits today only needs an honest new deadline.
    if (!wasMoved && !overdue.has(t.id)) continue;
    const minute = overdue.has(t.id) ? prefs.work_end_min : Math.max(minuteOfDay(t.due_at!, tz), Math.min(prefs.work_end_min, 1439));
    let to = atMinute(addDays(today, target), Math.min(minute, 1439), tz);
    if (to.getTime() <= now.getTime()) to = atMinute(addDays(today, target), 1439, tz);
    proposals.push({
      task_id: t.id,
      title: t.title,
      from: t.due_at!,
      to: to.toISOString(),
      reason: wasMoved
        ? `It scores lowest among the work competing for the same days, and ${formatMinutes(t.estimate_minutes)} is free by then.`
        : "It's already past due and still fits today. A fresh deadline keeps your list honest.",
    });
  }

  return { atRisk, proposals, demand: load(HORIZON_DAYS) || sum, capacity: Math.round(cumulative[HORIZON_DAYS]!) };
}

const dayOffset = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
