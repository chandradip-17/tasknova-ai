import { DAY, HOUR, relativeDay } from "../time";
import type { Energy, Task, TaskDependency } from "../types";

/**
 * Deterministic priority score, 0–100.
 *
 * The score is a plain sum of named factors, so the UI can show exactly where
 * every point came from and the same inputs always give the same order.
 */
export type FactorKey = "deadline" | "priority" | "impact" | "unblocks" | "effort" | "energy";

export interface Factor {
  key: FactorKey;
  label: string;
  points: number;
  max: number;
  detail: string;
}

export interface Scored {
  task: Task;
  score: number;
  factors: Factor[];
  reason: string;
  overdue: boolean;
  blockedBy: Task[];
}

export interface PriorityContext {
  now: Date;
  tz: string;
  tasks: Task[];
  dependencies: TaskDependency[];
  energy?: Energy | null;
}

export const FACTOR_MAX: Record<FactorKey, number> = { deadline: 40, priority: 25, impact: 15, unblocks: 10, effort: 5, energy: 5 };

/** A blocked task cannot be started, so it keeps only a fraction of its score. */
const BLOCKED_MULTIPLIER = 0.35;
const PRIORITY_POINTS = { critical: 25, high: 18, medium: 10, low: 3 } as const;
const ENERGY_RANK = { low: 0, medium: 1, high: 2 } as const;

export const isOpen = (t: Task) => t.status !== "completed" && t.status !== "archived";
export const isOverdue = (t: Task, now: Date) => isOpen(t) && t.due_at !== null && Date.parse(t.due_at) < now.getTime();

function deadlinePoints(task: Task, now: Date): number {
  if (!task.due_at) return 4;
  const left = Date.parse(task.due_at) - now.getTime();
  if (left < 0) return 40;
  const days = left / DAY;
  // Linear between anchors: easy to explain, no cliff at midnight.
  const anchors: [number, number][] = [[0, 39], [1, 34], [3, 26], [7, 16], [14, 9], [30, 5]];
  for (let i = 1; i < anchors.length; i++) {
    const [d1, p1] = anchors[i]!;
    const [d0, p0] = anchors[i - 1]!;
    if (days <= d1) return p0 + ((days - d0) / (d1 - d0)) * (p1 - p0);
  }
  return 5;
}

function effortPoints(task: Task, now: Date): { points: number; detail: string } {
  if (task.due_at) {
    const hoursLeft = (Date.parse(task.due_at) - now.getTime()) / HOUR;
    // Roughly a third of clock time before a deadline is workable.
    if (hoursLeft > 0 && task.estimate_minutes / 60 > hoursLeft / 3) return { points: 5, detail: "Needs to start now to fit before the deadline" };
  }
  if (task.estimate_minutes <= 30) return { points: 4, detail: "Quick win, 30 minutes or less" };
  if (task.estimate_minutes <= 60) return { points: 2, detail: "Fits in one sitting" };
  return { points: 0, detail: "Longer piece of work" };
}

export function scoreTask(task: Task, ctx: PriorityContext, index = indexDependencies(ctx)): Scored {
  const overdue = isOverdue(task, ctx.now);
  const blockedBy = index.blockers.get(task.id) ?? [];
  const unblocks = index.dependents.get(task.id) ?? 0;
  const effort = effortPoints(task, ctx.now);
  const due = task.due_at ? relativeDay(task.due_at, ctx.now, ctx.tz) : null;

  let energyPoints = 0;
  let energyDetail = "Set your energy level to tune this";
  if (ctx.energy) {
    const gap = Math.abs(ENERGY_RANK[ctx.energy] - ENERGY_RANK[task.energy]);
    energyPoints = gap === 0 ? 5 : gap === 1 ? 2 : 0;
    energyDetail = gap === 0 ? `Matches your ${ctx.energy} energy` : `Needs ${task.energy} energy, you're at ${ctx.energy}`;
  }

  const factors: Factor[] = [
    { key: "deadline", label: "Deadline", points: deadlinePoints(task, ctx.now), max: FACTOR_MAX.deadline, detail: !due ? "No deadline" : overdue ? `Was due ${due}` : `Due ${due}` },
    { key: "priority", label: "Your priority", points: PRIORITY_POINTS[task.priority], max: FACTOR_MAX.priority, detail: `You marked it ${task.priority}` },
    { key: "impact", label: "Impact", points: ((task.impact - 1) / 4) * 15, max: FACTOR_MAX.impact, detail: `Impact ${task.impact} of 5` },
    { key: "unblocks", label: "Unblocks", points: Math.min(10, unblocks * 4), max: FACTOR_MAX.unblocks, detail: unblocks ? `${unblocks} ${unblocks === 1 ? "task is" : "tasks are"} waiting on this` : "Nothing is waiting on this" },
    { key: "effort", label: "Effort", points: effort.points, max: FACTOR_MAX.effort, detail: effort.detail },
    { key: "energy", label: "Energy fit", points: energyPoints, max: FACTOR_MAX.energy, detail: energyDetail },
  ].map((f) => ({ ...f, points: Math.round(f.points * 10) / 10 }) as Factor);

  const sum = factors.reduce((n, f) => n + f.points, 0);
  const score = Math.round(Math.min(100, blockedBy.length ? sum * BLOCKED_MULTIPLIER : sum));
  return { task, score, factors, overdue, blockedBy, reason: explain(task, { overdue, due, unblocks, blockedBy, effort: effort.points, energyMatch: energyPoints === 5 ? ctx.energy! : null }) };
}

function explain(
  task: Task,
  x: { overdue: boolean; due: string | null; unblocks: number; blockedBy: Task[]; effort: number; energyMatch: Energy | null },
): string {
  if (x.blockedBy.length) return `Waiting on “${x.blockedBy[0]!.title}”${x.blockedBy.length > 1 ? ` and ${x.blockedBy.length - 1} more` : ""}.`;
  const because: string[] = [];
  if (task.priority === "critical") because.push("is critical");
  else if (task.priority === "high") because.push("has high importance");
  else if (task.impact >= 4) because.push("has high impact");
  if (x.overdue) because.push(`was due ${x.due}`);
  else if (x.due && /today|tomorrow|in \d days/.test(x.due)) because.push(`is due ${x.due}`);
  if (x.unblocks) because.push(`unblocks ${x.unblocks} other ${x.unblocks === 1 ? "task" : "tasks"}`);
  if (because.length < 2 && x.energyMatch) because.push(`suits your ${x.energyMatch} energy`);
  if (because.length < 2 && task.estimate_minutes <= 30) because.push("is a quick win");
  if (!because.length) return "Nothing more urgent is competing with it.";
  const last = because.pop()!;
  return `Recommended because this task ${because.length ? `${because.join(", ")} and ${last}` : last}.`;
}

function indexDependencies(ctx: PriorityContext) {
  const byId = new Map(ctx.tasks.map((t) => [t.id, t]));
  const blockers = new Map<string, Task[]>();
  const dependents = new Map<string, number>();
  for (const d of ctx.dependencies) {
    const task = byId.get(d.task_id);
    const on = byId.get(d.depends_on_id);
    if (!task || !on || !isOpen(on) || !isOpen(task)) continue;
    blockers.set(task.id, [...(blockers.get(task.id) ?? []), on]);
    dependents.set(on.id, (dependents.get(on.id) ?? 0) + 1);
  }
  return { blockers, dependents };
}

/** Open tasks, best first. Ties break on deadline, then age, so order is stable. */
export function rankTasks(ctx: PriorityContext): Scored[] {
  const index = indexDependencies(ctx);
  return ctx.tasks
    .filter(isOpen)
    .map((t) => scoreTask(t, ctx, index))
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.task.due_at ?? "9999").localeCompare(b.task.due_at ?? "9999") ||
        a.task.created_at.localeCompare(b.task.created_at) ||
        a.task.id.localeCompare(b.task.id),
    );
}

/** Energy is a feeling about today, so yesterday's answer no longer counts. */
export function activeEnergy(prefs: { current_energy: Energy | null; energy_set_at: string | null }, now: Date): Energy | null {
  if (!prefs.current_energy || !prefs.energy_set_at) return null;
  return now.getTime() - Date.parse(prefs.energy_set_at) < 8 * HOUR ? prefs.current_energy : null;
}
