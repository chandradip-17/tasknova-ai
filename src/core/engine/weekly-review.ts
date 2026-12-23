import { z } from "zod";
import { addDays, dayKey, daysBetween, formatDay, formatMinutes, weekStart } from "../time";
import type { Snapshot } from "../types";
import { analyse, goalProgress, isDone } from "./analytics";
import { rankTasks } from "./priority";
import { detectNudges } from "./procrastination";

export interface ReviewFacts {
  week: { from: string; to: string };
  /** Days of this week still to come, so a part-finished week is never judged against a whole one. */
  daysLeft: number;
  completed: { title: string; priority: string }[];
  completedCount: number;
  previousCompletedCount: number;
  focusMinutes: number;
  previousFocusMinutes: number;
  focusSessions: number;
  incomplete: { title: string; due: string | null; overdue: boolean }[];
  incompleteCount: number;
  goals: { title: string; percent: number; done: number; total: number; targetDate: string | null }[];
  busiestDay: { day: string; completed: number } | null;
  postponed: { title: string; times: number }[];
  streak: number;
  nextUp: { task_id: string; title: string; reason: string }[];
}

type Input = Pick<Snapshot, "tasks" | "focus_sessions" | "goals" | "task_dependencies"> & { now: Date; tz: string; workingDays: number[] };

export function reviewFacts(input: Input): ReviewFacts {
  const { now, tz } = input;
  const from = weekStart(dayKey(now, tz));
  const to = addDays(from, 6);
  const within = (iso: string | null, start: string, days: number) => !!iso && dayKey(iso, tz) >= start && dayKey(iso, tz) < addDays(start, days);
  const a = analyse(input);
  const done = input.tasks.filter((t) => isDone(t) && within(t.completed_at, from, 7));
  const sessions = input.focus_sessions.filter((s) => within(s.ended_at, from, 7));
  const minutes = (rows: typeof sessions) => Math.round(rows.reduce((n, s) => n + s.actual_seconds / 60, 0));
  const incomplete = input.tasks.filter((t) => t.status !== "completed" && t.status !== "archived" && t.due_at && dayKey(t.due_at, tz) <= to);
  const best = a.days.filter((d) => d.day >= from && d.completed > 0).sort((x, y) => y.completed - x.completed)[0];
  const weight = { critical: 0, high: 1, medium: 2, low: 3 };

  return {
    week: { from, to },
    daysLeft: daysBetween(dayKey(now, tz), to),
    completed: [...done].sort((x, y) => weight[x.priority] - weight[y.priority]).slice(0, 8).map((t) => ({ title: t.title, priority: t.priority })),
    completedCount: done.length,
    previousCompletedCount: input.tasks.filter((t) => within(t.completed_at, addDays(from, -7), 7)).length,
    focusMinutes: minutes(sessions),
    previousFocusMinutes: minutes(input.focus_sessions.filter((s) => within(s.ended_at, addDays(from, -7), 7))),
    focusSessions: sessions.filter((s) => s.status === "completed").length,
    incomplete: incomplete.slice(0, 8).map((t) => ({ title: t.title, due: dayKey(t.due_at!, tz), overdue: Date.parse(t.due_at!) < now.getTime() })),
    incompleteCount: incomplete.length,
    goals: input.goals.filter((g) => g.status === "active").map((g) => ({ title: g.title, ...goalProgress(g.id, input.tasks), targetDate: g.target_date })),
    busiestDay: best ? { day: formatDay(best.day, { weekday: "long" }), completed: best.completed } : null,
    postponed: detectNudges(input.tasks, now).filter((n) => n.kind === "postponed").slice(0, 3).map((n) => ({ title: n.title, times: input.tasks.find((t) => t.id === n.task_id)!.postponed_count })),
    streak: a.streak.current,
    nextUp: rankTasks({ now, tz, tasks: input.tasks, dependencies: input.task_dependencies }).filter((s) => !s.blockedBy.length).slice(0, 3).map((s) => ({ task_id: s.task.id, title: s.task.title, reason: s.reason })),
  };
}

export const NarrativeSchema = z.object({
  headline: z.string().describe("One sentence that sums up the week, under 16 words"),
  achievements: z.array(z.string()).describe("One to three sentences on what went well"),
  patterns: z.array(z.string()).describe("One to three sentences on patterns visible in the facts"),
  improvements: z.array(z.string()).describe("One to three small, specific changes to try next week"),
});
export type Narrative = z.infer<typeof NarrativeSchema>;

/** Wording built directly from the facts. Used without a model, and whenever a model's draft fails the number check. */
export function narrate(f: ReviewFacts): Narrative {
  const tasks = (n: number) => `${n} ${n === 1 ? "task" : "tasks"}`;
  const achievements: string[] = [];
  const patterns: string[] = [];
  const improvements: string[] = [];

  if (f.completedCount) achievements.push(`You finished ${tasks(f.completedCount)}${f.completed[0] ? `, including “${f.completed[0].title}”` : ""}.`);
  if (f.focusSessions) achievements.push(`${f.focusSessions} focus ${f.focusSessions === 1 ? "session" : "sessions"} added up to ${formatMinutes(f.focusMinutes)}.`);
  const lead = [...f.goals].sort((a, b) => b.percent - a.percent)[0];
  if (lead && lead.percent > 0) achievements.push(`“${lead.title}” is ${lead.percent}% complete.`);
  if (!achievements.length) achievements.push("Nothing was marked complete this week. Some weeks are for other things.");

  if (f.previousCompletedCount || f.completedCount) {
    const d = f.completedCount - f.previousCompletedCount;
    if (d < 0 && f.daysLeft > 0) patterns.push(`${tasks(f.completedCount)} so far, against ${f.previousCompletedCount} in the whole of last week, with ${f.daysLeft} ${f.daysLeft === 1 ? "day" : "days"} to go.`);
    else patterns.push(d === 0 ? `Same pace as last week: ${tasks(f.completedCount)} both times.` : `${Math.abs(d)} ${d > 0 ? "more" : "fewer"} than last week's ${f.previousCompletedCount}.`);
  }
  if (f.busiestDay && f.busiestDay.completed > 1) patterns.push(`${f.busiestDay.day} was your most productive day, with ${tasks(f.busiestDay.completed)} finished.`);
  if (f.postponed[0]) patterns.push(`“${f.postponed[0].title}” has been postponed ${f.postponed[0].times} times.`);
  if (!patterns.length) patterns.push("There isn't enough activity yet to see a pattern.");

  if (f.postponed[0]) improvements.push(`Split “${f.postponed[0].title}” and do only the first step.`);
  if (f.incomplete.filter((t) => t.overdue).length >= 2) improvements.push("Run Task Rescue to give overdue work realistic dates.");
  if (!f.focusSessions) improvements.push("Try one focus session on your most important task.");
  if (!improvements.length) improvements.push("Plan each morning before opening anything else. It keeps the top task on top.");

  const headline = !f.completedCount
    ? "A quiet week, and a clean start for the next one."
    : f.completedCount > f.previousCompletedCount
      ? `You're building momentum: ${tasks(f.completedCount)} done this week.`
      : f.daysLeft > 1 ? `${tasks(f.completedCount)} done so far, with time left to add to it.` : `${tasks(f.completedCount)} done this week. Here's what to carry forward.`;
  return { headline, achievements, patterns, improvements };
}

/** Every number a model writes must already exist in the facts. If not, the draft is discarded. */
export function isGrounded(n: Narrative, f: ReviewFacts): boolean {
  const known = new Set((JSON.stringify(f).match(/\d+/g) ?? []).map(Number));
  const add = (x: number) => known.add(Math.abs(Math.round(x)));
  add(f.completedCount - f.previousCompletedCount);
  add(f.focusMinutes - f.previousFocusMinutes);
  for (const m of [f.focusMinutes, f.previousFocusMinutes]) { add(Math.floor(m / 60)); add(m % 60); add(m / 60); }
  if (f.previousCompletedCount) add((f.completedCount / f.previousCompletedCount - 1) * 100);
  if (f.previousFocusMinutes) add((f.focusMinutes / f.previousFocusMinutes - 1) * 100);
  // Advice may contain its own small numbers ("try 25 minutes"); claims about the past may not.
  const claims = [n.headline, ...n.achievements, ...n.patterns].join(" ").replace(/(\d),(\d)/g, "$1$2");
  return (claims.match(/\d+(\.\d+)?/g) ?? []).every((x) => known.has(Math.round(Number(x))));
}
