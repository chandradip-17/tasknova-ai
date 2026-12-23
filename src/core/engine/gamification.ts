import { addDays, dayKey, weekStart } from "../time";
import type { Priority, Snapshot, Task } from "../types";
import { activeDays, computeStreak, isDone } from "./analytics";

/** Rewards finishing and pacing, never hours. Focus XP stops at a healthy daily ceiling. */
export const TASK_XP: Record<Priority, number> = { low: 5, medium: 10, high: 15, critical: 20 };
export const ON_TIME_BONUS = 5;
export const GOAL_XP = 100;
export const CHALLENGE_XP = 50;
export const MINUTES_PER_FOCUS_XP = 5;
/** Beyond four focused hours a day, extra time earns nothing. */
export const DAILY_FOCUS_XP_MINUTES = 240;

export function taskXp(task: Pick<Task, "priority" | "due_at">, completedAt: string): number {
  return TASK_XP[task.priority] + (task.due_at && Date.parse(completedAt) <= Date.parse(task.due_at) ? ON_TIME_BONUS : 0);
}

export function focusXp(minutes: number, alreadyToday: number): number {
  const counted = Math.max(0, Math.min(minutes, DAILY_FOCUS_XP_MINUTES - alreadyToday));
  return Math.floor(counted / MINUTES_PER_FOCUS_XP);
}

/** Total XP needed to reach a level: 0, 100, 250, 450, 700 … */
export const xpForLevel = (level: number): number => ((level - 1) * (level + 2) * 50) / 2;

const TITLES = ["Spark", "Kindling", "Ignition", "Lift-off", "Orbit", "Nova", "Supernova", "Constellation", "Galaxy", "Cosmos"];

export function levelFor(xp: number) {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  const floor = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, title: TITLES[Math.min(level, TITLES.length) - 1]!, xp, floor, next, percent: Math.round(((xp - floor) / (next - floor)) * 100) };
}

export interface AchievementDef {
  code: string;
  name: string;
  description: string;
  icon: "sparkles" | "calendar" | "timer" | "flame" | "medal" | "flag" | "trophy" | "clock" | "rotate" | "target";
  xp: number;
  progress: (s: Stats) => [current: number, target: number];
}

export interface Stats {
  completed: number;
  onTime: number;
  comebacks: number;
  focusSessions: number;
  daysPlanned: number;
  bestStreak: number;
  goalsCompleted: number;
  milestonesCompleted: number;
}

/** Mirrors the seed rows in supabase/migrations (a test keeps them in step). */
export const ACHIEVEMENTS: AchievementDef[] = [
  { code: "first_task", name: "First Task", description: "Complete your first task.", icon: "sparkles", xp: 20, progress: (s) => [s.completed, 1] },
  { code: "planner", name: "Day Architect", description: "Plan three different days.", icon: "calendar", xp: 30, progress: (s) => [s.daysPlanned, 3] },
  { code: "focus_master", name: "Focus Master", description: "Complete five focus sessions.", icon: "timer", xp: 40, progress: (s) => [s.focusSessions, 5] },
  { code: "streak_3", name: "Finding Rhythm", description: "Keep a three-day streak.", icon: "flame", xp: 30, progress: (s) => [s.bestStreak, 3] },
  { code: "streak_7", name: "Consistency Champion", description: "Maintain a seven-day streak.", icon: "medal", xp: 70, progress: (s) => [s.bestStreak, 7] },
  { code: "milestone_done", name: "Milestone Reached", description: "Finish every task in a milestone.", icon: "flag", xp: 40, progress: (s) => [s.milestonesCompleted, 1] },
  { code: "goal_crusher", name: "Goal Crusher", description: "Complete a major goal.", icon: "trophy", xp: 100, progress: (s) => [s.goalsCompleted, 1] },
  { code: "on_time_10", name: "Right on Time", description: "Finish ten tasks on or before their deadline.", icon: "clock", xp: 50, progress: (s) => [s.onTime, 10] },
  { code: "comeback", name: "Comeback", description: "Finish a task you had postponed three or more times.", icon: "rotate", xp: 40, progress: (s) => [s.comebacks, 1] },
  { code: "tasks_50", name: "Half Century", description: "Complete fifty tasks.", icon: "target", xp: 80, progress: (s) => [s.completed, 50] },
];

type StatsInput = Pick<Snapshot, "tasks" | "focus_sessions" | "goals" | "milestones" | "productivity_logs">;

export function computeStats(s: StatsInput, opts: { now: Date; tz: string; workingDays: number[] }): Stats {
  const done = s.tasks.filter(isDone);
  return {
    completed: done.length,
    onTime: done.filter((t) => t.due_at && t.completed_at! <= t.due_at).length,
    comebacks: done.filter((t) => t.postponed_count >= 3).length,
    focusSessions: s.focus_sessions.filter((f) => f.status === "completed").length,
    daysPlanned: s.productivity_logs.filter((l) => l.kind === "day_planned").length,
    bestStreak: computeStreak(activeDays({ ...s, tz: opts.tz }), dayKey(opts.now, opts.tz), opts.workingDays).best,
    goalsCompleted: s.goals.filter((g) => g.status === "completed").length,
    milestonesCompleted: s.milestones.filter((m) => m.completed_at).length,
  };
}

export const newlyUnlocked = (stats: Stats, have: Set<string>) =>
  ACHIEVEMENTS.filter((a) => !have.has(a.code) && a.progress(stats)[0] >= a.progress(stats)[1]);

export interface Challenge { key: string; title: string; description: string; current: number; target: number; done: boolean; claimed: boolean }

const CHALLENGES: { title: string; description: string; target: number; count: (s: StatsInput, inWeek: (iso: string) => boolean) => number }[] = [
  { title: "Steady hands", description: "Complete eight tasks this week.", target: 8, count: (s, w) => s.tasks.filter((t) => t.completed_at && w(t.completed_at)).length },
  { title: "Deep work", description: "Finish four focus sessions this week.", target: 4, count: (s, w) => s.focus_sessions.filter((f) => f.status === "completed" && w(f.ended_at)).length },
  { title: "What matters", description: "Finish three high or critical tasks this week.", target: 3, count: (s, w) => s.tasks.filter((t) => t.completed_at && w(t.completed_at) && (t.priority === "high" || t.priority === "critical")).length },
  { title: "Plan ahead", description: "Plan three of your days this week.", target: 3, count: (s, w) => s.productivity_logs.filter((l) => l.kind === "day_planned" && w(l.occurred_at)).length },
];

/** One challenge a week, the same for everyone, chosen by the week itself. */
export function weeklyChallenge(s: StatsInput, now: Date, tz: string): Challenge {
  const monday = weekStart(dayKey(now, tz));
  const end = addDays(monday, 7);
  const inWeek = (iso: string) => dayKey(iso, tz) >= monday && dayKey(iso, tz) < end;
  const def = CHALLENGES[Math.floor(Date.parse(monday) / (7 * 86_400_000)) % CHALLENGES.length]!;
  const current = def.count(s, inWeek);
  const key = `challenge:${monday}`;
  return { key, title: def.title, description: def.description, target: def.target, current: Math.min(current, def.target), done: current >= def.target, claimed: s.productivity_logs.some((l) => l.dedupe_key === key) };
}

export const totalXp = (logs: Pick<Snapshot["productivity_logs"][number], "xp">[]) => logs.reduce((n, l) => n + l.xp, 0);
