import { z } from "zod";
import { clip } from "./text";
import { addDays, atMinute, weekdayOf } from "./time";
import { ENERGIES, PRIORITIES, type Preferences } from "./types";

/**
 * The contract between "something proposed a plan" (Claude or the template
 * engine) and the rest of the app. Everything passes through sanitisePlan
 * before a person sees it, and nothing is saved until they approve it.
 */
export const PlanTaskSchema = z.object({
  key: z.string().describe("Short unique id such as t1, used by depends_on"),
  title: z.string().describe("Starts with a verb; one concrete, finishable action"),
  description: z.string().describe("One or two sentences on what done looks like"),
  estimate_minutes: z.number().int().describe("Realistic focused minutes, 15 to 480"),
  priority: z.enum(PRIORITIES),
  impact: z.number().int().describe("1 to 5: how much this moves the goal"),
  energy: z.enum(ENERGIES).describe("Mental energy the task needs"),
  due_day: z.number().int().describe("Day number counted from today, where 1 is today"),
  depends_on: z.array(z.string()).describe("Keys of tasks that must finish first"),
});

export const PlanPhaseSchema = z.object({
  title: z.string(),
  description: z.string().describe("What is true when this phase is finished"),
  start_day: z.number().int(),
  end_day: z.number().int(),
  tasks: z.array(PlanTaskSchema),
});

export const PlanDraftSchema = z.object({
  title: z.string().describe("The goal, restated in under ten words"),
  summary: z.string().describe("Two sentences on the approach"),
  category: z.enum(["learning", "career", "business", "project", "health", "personal"]),
  total_days: z.number().int(),
  assumptions: z.array(z.string()).describe("What you assumed because the user didn't say; at most four"),
  phases: z.array(PlanPhaseSchema),
});

export type PlanTask = z.infer<typeof PlanTaskSchema>;
export type PlanPhase = z.infer<typeof PlanPhaseSchema>;
export type PlanDraft = z.infer<typeof PlanDraftSchema>;

export interface PlanCheck {
  plan: PlanDraft;
  taskCount: number;
  totalMinutes: number;
  /** Realistic working minutes between today and the end of the plan. */
  capacityMinutes: number;
  warnings: string[];
}

export const PLAN_LIMITS = { phases: 8, tasksPerPhase: 12, tasks: 60, days: 365 };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));
const text = (s: string, max: number) => clip(s.replace(/\s+/g, " ").trim(), max);

/**
 * Turns an untrusted plan into a safe one: bounds every number, drops unknown or
 * circular dependencies, and moves a task that was due before its prerequisite.
 */
export function sanitisePlan(raw: PlanDraft, prefs?: Pick<Preferences, "work_start_min" | "work_end_min" | "working_days">, today?: string): PlanCheck {
  const days = clamp(raw.total_days, 1, PLAN_LIMITS.days);
  const warnings: string[] = [];
  const keys = new Map<string, string>();
  let n = 0;

  const phases = raw.phases.slice(0, PLAN_LIMITS.phases).map((p) => {
    const start = clamp(p.start_day, 1, days);
    const end = clamp(p.end_day, start, days);
    const tasks = p.tasks.slice(0, PLAN_LIMITS.tasksPerPhase).flatMap((t) => {
      const title = text(t.title, 200);
      if (!title || n >= PLAN_LIMITS.tasks) return [];
      const key = `t${++n}`;
      if (!keys.has(t.key)) keys.set(t.key, key);
      return [{
        key, title, description: text(t.description, 1000),
        estimate_minutes: clamp(clamp(t.estimate_minutes, 15, 480) / 5, 3, 96) * 5,
        priority: t.priority, impact: clamp(t.impact, 1, 5), energy: t.energy,
        due_day: clamp(t.due_day, start, end), depends_on: t.depends_on,
      }];
    });
    return { title: text(p.title, 120) || "Phase", description: text(p.description, 500), start_day: start, end_day: end, tasks };
  }).filter((p) => p.tasks.length > 0);

  const all = phases.flatMap((p) => p.tasks);
  const byKey = new Map(all.map((t) => [t.key, t]));
  let dropped = 0;
  // Clear every edge first, then add them back one at a time, so each cycle check only sees accepted edges.
  const requested = new Map(all.map((t) => [t.key, t.depends_on]));
  for (const t of all) t.depends_on = [];
  for (const t of all) {
    const asked = requested.get(t.key)!;
    const wanted = [...new Set(asked.map((k) => keys.get(k)).filter((k): k is string => !!k && k !== t.key))];
    dropped += asked.length - wanted.length;
    for (const k of wanted) {
      if (reaches(k, t.key, byKey)) dropped++;
      else t.depends_on.push(k);
    }
  }
  if (dropped) warnings.push("Some task dependencies didn't make sense and were removed.");
  for (const t of topological(all, byKey)) for (const k of t.depends_on) t.due_day = Math.max(t.due_day, byKey.get(k)!.due_day);

  const totalMinutes = all.reduce((sum, t) => sum + t.estimate_minutes, 0);
  let capacityMinutes = 0;
  if (prefs && today) {
    for (let i = 0; i < days; i++) if (prefs.working_days.includes(weekdayOf(addDays(today, i)))) capacityMinutes += (prefs.work_end_min - prefs.work_start_min) * 0.7;
    capacityMinutes = Math.round(capacityMinutes);
    if (totalMinutes > capacityMinutes) warnings.push("This is more work than your working hours allow before the end date. Remove some tasks or give yourself longer.");
  }
  return {
    plan: { title: text(raw.title, 160) || "New goal", summary: text(raw.summary, 600), category: raw.category, total_days: days, assumptions: raw.assumptions.slice(0, 4).map((a) => text(a, 240)).filter(Boolean), phases },
    taskCount: all.length, totalMinutes, capacityMinutes, warnings,
  };
}

/** True when `from` already depends, directly or not, on `target`. */
function reaches(from: string, target: string, byKey: Map<string, PlanTask>, seen = new Set<string>()): boolean {
  if (from === target) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return (byKey.get(from)?.depends_on ?? []).some((k) => reaches(k, target, byKey, seen));
}

function topological(all: PlanTask[], byKey: Map<string, PlanTask>): PlanTask[] {
  const out: PlanTask[] = [];
  const seen = new Set<string>();
  const visit = (t: PlanTask) => {
    if (seen.has(t.key)) return;
    seen.add(t.key);
    for (const k of t.depends_on) { const d = byKey.get(k); if (d) visit(d); }
    out.push(t);
  };
  all.forEach(visit);
  return out;
}

/** Day 1 is today. Deadlines land at the end of the working day. */
export const dueDate = (today: string, day: number, prefs: Pick<Preferences, "work_end_min" | "timezone">) =>
  atMinute(addDays(today, day - 1), Math.min(prefs.work_end_min, 1439), prefs.timezone).toISOString();
