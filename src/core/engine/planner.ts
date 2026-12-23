import { addDays, atMinute, dayKey, formatMinutes, MINUTE, weekdayOf } from "../time";
import type { CalendarEvent, Preferences, Task, TaskDependency } from "../types";
import { isOpen, rankTasks, type Scored } from "./priority";

/**
 * Packs ranked tasks into the free time of one day.
 *
 * Hard guarantees (tested): blocks never overlap each other or a calendar
 * event, never leave working hours, and never exceed the minutes the user said
 * they have. AI may suggest an order; it cannot break these rules.
 */
export interface PlannedBlock {
  task_id: string | null;
  kind: "task" | "break";
  title: string;
  starts_at: string;
  ends_at: string;
}

export interface DayPlan {
  day: string;
  blocks: PlannedBlock[];
  /** Tasks that did not fit, with the reason. */
  leftOut: { task_id: string; title: string; reason: string }[];
  availableMinutes: number;
  scheduledMinutes: number;
  breakMinutes: number;
}

export interface PlanInput {
  day: string;
  now: Date;
  prefs: Pick<Preferences, "work_start_min" | "work_end_min" | "working_days" | "timezone" | "focus_minutes" | "break_minutes">;
  tasks: Task[];
  dependencies: TaskDependency[];
  events: Pick<CalendarEvent, "starts_at" | "ends_at">[];
  energy?: "low" | "medium" | "high" | null;
  /** "I only have three hours": caps task + break time. */
  minutesAvailable?: number;
  /** Preferred order. Unknown ids are ignored; missing tasks follow in ranked order. */
  order?: string[];
  /** Restrict the plan to these tasks. */
  only?: string[];
}

type Slot = { start: number; end: number };

/** Longest unbroken stretch of work before a break is inserted. */
const MAX_STRETCH = 90;
const MIN_CHUNK = 15;
/** Work this short is never cut in two by a break. */
const WHOLE = 30;

/** Free working time on a day, with events removed and the past trimmed off. */
export function freeSlots(input: Pick<PlanInput, "day" | "now" | "events"> & { prefs: Pick<Preferences, "work_start_min" | "work_end_min" | "timezone"> }): Slot[] {
  const { prefs, day } = input;
  let start = atMinute(day, prefs.work_start_min, prefs.timezone).getTime();
  const end = atMinute(day, prefs.work_end_min, prefs.timezone).getTime();
  if (dayKey(input.now, prefs.timezone) === day) {
    const step = 5 * MINUTE;
    start = Math.max(start, Math.ceil(input.now.getTime() / step) * step);
  } else if (day < dayKey(input.now, prefs.timezone)) return [];
  if (start >= end) return [];

  let slots: Slot[] = [{ start, end }];
  for (const e of input.events) {
    const from = Date.parse(e.starts_at);
    const to = Date.parse(e.ends_at);
    slots = slots.flatMap((s) => {
      if (to <= s.start || from >= s.end) return [s];
      return [{ start: s.start, end: from }, { start: to, end: s.end }].filter((x) => x.end - x.start >= 5 * MINUTE);
    });
  }
  return slots;
}

export const slotMinutes = (slots: Slot[]) => slots.reduce((n, s) => n + (s.end - s.start) / MINUTE, 0);

export function planDay(input: PlanInput): DayPlan {
  const { prefs } = input;
  const slots = freeSlots(input);
  const free = Math.floor(slotMinutes(slots));
  const available = Math.min(free, input.minutesAvailable ?? free);

  const ranked = rankTasks({ now: input.now, tz: prefs.timezone, tasks: input.tasks, dependencies: input.dependencies, energy: input.energy });
  const queue = orderQueue(ranked, input);

  const openIds = new Set(input.tasks.filter(isOpen).map((t) => t.id));
  const needs = new Map<string, string[]>();
  for (const d of input.dependencies) {
    if (openIds.has(d.task_id) && openIds.has(d.depends_on_id)) needs.set(d.task_id, [...(needs.get(d.task_id) ?? []), d.depends_on_id]);
  }

  const blocks: PlannedBlock[] = [];
  const leftOut: DayPlan["leftOut"] = [];
  const placed = new Set<string>();
  let budget = available;
  let slotIndex = 0;
  let cursor = slots[0]?.start ?? 0;
  let stretch = 0;
  let scheduled = 0;
  let breaks = 0;

  const nextSlot = () => {
    slotIndex++;
    cursor = slots[slotIndex]?.start ?? 0;
    stretch = 0; // a meeting is a change of context, so the stretch restarts
  };
  const roomInSlot = () => (slots[slotIndex] ? Math.floor((slots[slotIndex]!.end - cursor) / MINUTE) : 0);
  const totalRoom = () => {
    let room = roomInSlot();
    for (let i = slotIndex + 1; i < slots.length; i++) room += (slots[i]!.end - slots[i]!.start) / MINUTE;
    return Math.min(room, budget);
  };

  const pending = [...queue];
  let progressed = true;
  while (pending.length && progressed) {
    progressed = false;
    for (let i = 0; i < pending.length; i++) {
      const { task } = pending[i]!;
      const waiting = (needs.get(task.id) ?? []).filter((id) => !placed.has(id));
      if (waiting.length) continue; // may become possible once its dependency is placed
      pending.splice(i, 1);
      progressed = true;

      // Work that would only half-fit is left out, unless it is too big for any one day anyway.
      const room = totalRoom();
      const partial = task.estimate_minutes > 240;
      const want = partial ? Math.min(task.estimate_minutes, 120) : task.estimate_minutes;
      const overhead = Math.floor((stretch + want - 1) / MAX_STRETCH) * prefs.break_minutes;
      if (want + overhead > room || room < 5) {
        leftOut.push({ task_id: task.id, title: task.title, reason: room < MIN_CHUNK ? "The day is full" : `Needs ${formatMinutes(want)}, ${formatMinutes(room)} left` });
        break;
      }

      const checkpoint = { blocks: blocks.length, budget, slotIndex, cursor, stretch, scheduled, breaks };
      let remaining = want;
      while (remaining > 0) {
        if (!slots[slotIndex] || budget <= 0) break;
        if (stretch >= MAX_STRETCH) {
          const length = Math.min(prefs.break_minutes, roomInSlot(), budget);
          if (length > 0) {
            blocks.push(block(null, "break", "Break", cursor, length));
            cursor += length * MINUTE;
            budget -= length;
            breaks += length;
          }
          stretch = 0;
          continue;
        }
        const untilBreak = MAX_STRETCH - stretch;
        if (untilBreak < remaining && remaining <= WHOLE) {
          stretch = MAX_STRETCH; // take the break first, then do the task in one go
          continue;
        }
        // Leave enough for after the break to be worth sitting down for.
        const upToBreak = remaining > untilBreak && remaining - untilBreak < MIN_CHUNK ? remaining - MIN_CHUNK : untilBreak;
        const chunk = Math.min(remaining, roomInSlot(), upToBreak, budget);
        // Avoid a useless sliver before a meeting or a break.
        if (chunk < Math.min(MIN_CHUNK, remaining)) {
          if (MAX_STRETCH - stretch < MIN_CHUNK && roomInSlot() >= MIN_CHUNK) stretch = MAX_STRETCH;
          else if (budget < MIN_CHUNK) break;
          else nextSlot();
          continue;
        }
        blocks.push(block(task.id, "task", task.title, cursor, chunk));
        cursor += chunk * MINUTE;
        budget -= chunk;
        stretch += chunk;
        scheduled += chunk;
        remaining -= chunk;
      }
      if (remaining > 0) {
        blocks.length = checkpoint.blocks;
        ({ budget, slotIndex, cursor, stretch, scheduled, breaks } = checkpoint);
        leftOut.push({ task_id: task.id, title: task.title, reason: `Needs ${formatMinutes(want)} and the free gaps are too short` });
      } else placed.add(task.id);
      break;
    }
  }
  for (const { task } of pending) leftOut.push({ task_id: task.id, title: task.title, reason: "Waiting on a task that isn't in today's plan" });
  while (blocks.at(-1)?.kind === "break") breaks -= minutesOf(blocks.pop()!);

  return { day: input.day, blocks, leftOut, availableMinutes: available, scheduledMinutes: scheduled, breakMinutes: breaks };
}

function orderQueue(ranked: Scored[], input: PlanInput): Scored[] {
  let queue = ranked.filter((s) => s.task.status !== "backlog" || input.only?.includes(s.task.id));
  if (input.only) queue = queue.filter((s) => input.only!.includes(s.task.id));
  if (!input.order?.length) return queue;
  const rank = new Map(input.order.map((id, i) => [id, i]));
  return [...queue].sort((a, b) => (rank.get(a.task.id) ?? 1e6) - (rank.get(b.task.id) ?? 1e6));
}

const block = (task_id: string | null, kind: PlannedBlock["kind"], title: string, start: number, minutes: number): PlannedBlock => ({
  task_id, kind, title, starts_at: new Date(start).toISOString(), ends_at: new Date(start + minutes * MINUTE).toISOString(),
});

export const minutesOf = (b: { starts_at: string; ends_at: string }) => (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / MINUTE;

/** The next day the user works, starting from `from` (inclusive). */
export function nextWorkingDay(from: string, workingDays: number[]): string {
  if (!workingDays.length) return from;
  let day = from;
  for (let i = 0; i < 7 && !workingDays.includes(weekdayOf(day)); i++) day = addDays(day, 1);
  return day;
}

export interface Conflict {
  a: { id: string; title: string };
  b: { id: string; title: string };
  starts_at: string;
}

/** Overlaps between anything that occupies time. */
export function findConflicts(items: { id: string; title: string; starts_at: string; ends_at: string }[]): Conflict[] {
  const sorted = [...items].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const out: Conflict[] = [];
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length && Date.parse(sorted[j]!.starts_at) < Date.parse(sorted[i]!.ends_at); j++) {
      out.push({ a: pick(sorted[i]!), b: pick(sorted[j]!), starts_at: sorted[j]!.starts_at });
    }
  }
  return out;
}
const pick = (x: { id: string; title: string }) => ({ id: x.id, title: x.title });
