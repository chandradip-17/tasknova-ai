import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { demoSnapshot } from "@/client/demo-seed";
import { analyse, computeStreak, goalProgress } from "@/core/engine/analytics";
import { ACHIEVEMENTS, computeStats, focusXp, levelFor, newlyUnlocked, taskXp, xpForLevel } from "@/core/engine/gamification";
import { buildNotifications } from "@/core/engine/notifications";
import { detectNudges } from "@/core/engine/procrastination";
import { isGrounded, narrate, reviewFacts } from "@/core/engine/weekly-review";
import type { FocusSession } from "@/core/types";
import { iso, NOW, prefs, task, USER } from "../helpers/fixtures";

const WEEK = [1, 2, 3, 4, 5];
const done = (at: string, over = {}) => task({ status: "completed", completed_at: iso(at), ...over });
const session = (ended_at: string, minutes: number, over: Partial<FocusSession> = {}): FocusSession => ({ id: crypto.randomUUID(), user_id: USER, task_id: null, planned_minutes: 25, actual_seconds: minutes * 60, status: "completed", started_at: iso(ended_at), ended_at: iso(ended_at), created_at: iso(ended_at), ...over });

describe("analytics", () => {
  it("reports nothing, rather than something, for a new account", () => {
    expect(analyse({ tasks: [], focus_sessions: [], now: NOW, tz: "UTC", workingDays: WEEK })).toMatchObject({ completed: 0, completionRate: null, onTimeRate: null, weekChange: null, avgCompletionHours: null, insights: [] });
  });
  it("counts exactly what is stored", () => {
    const tasks = [
      done("2026-03-10T10:00:00Z", { due_at: iso("2026-03-10T12:00:00Z") }), done("2026-03-09T10:00:00Z", { due_at: iso("2026-03-08T12:00:00Z") }),
      done("2026-03-02T10:00:00Z"), task({ due_at: iso("2026-03-01T12:00:00Z") }), task(), task({ status: "archived" }),
    ];
    const a = analyse({ tasks, focus_sessions: [session("2026-03-10T10:00:00Z", 25), session("2026-03-10T11:00:00Z", 7, { status: "abandoned" })], now: NOW, tz: "UTC", workingDays: WEEK });
    expect(a).toMatchObject({ completed: 3, pending: 2, overdue: 1, completionRate: 60, onTimeRate: 50, focusMinutes: 32, focusSessions: 1, thisWeek: { completed: 2, focusMinutes: 32 }, lastWeek: { completed: 1 }, weekChange: 100 });
    expect(a.days.reduce((n, d) => n + d.completed, 0)).toBe(3);
    expect(a.byHour[10]).toBe(3);
  });
  it("makes no claims from small samples", () => {
    expect(analyse({ tasks: [done("2026-03-10T10:00:00Z", { due_at: iso("2026-03-11") })], focus_sessions: [], now: NOW, tz: "UTC", workingDays: WEEK }).insights).toEqual([]);
  });
  it("weights goal progress by effort", () => {
    expect(goalProgress("g", [done("2026-03-10", { goal_id: "g", estimate_minutes: 30 }), task({ goal_id: "g", estimate_minutes: 90 })])).toEqual({ done: 1, total: 2, percent: 25 });
  });
});

describe("streaks and points", () => {
  it("bridges days off, and today isn't lost until it's over", () => {
    expect(computeStreak(new Set(["2026-03-05", "2026-03-06", "2026-03-09", "2026-03-10"]), "2026-03-11", WEEK)).toEqual({ current: 4, best: 4, activeToday: false });
    expect(computeStreak(new Set(["2026-03-05", "2026-03-06", "2026-03-10"]), "2026-03-11", WEEK)).toMatchObject({ current: 1, best: 2 });
  });
  it("stops rewarding focus after four hours a day", () => {
    expect([focusXp(25, 0), focusXp(60, 220), focusXp(60, 240), focusXp(60, 500)]).toEqual([5, 4, 0, 0]);
  });
  it("adds a bonus for finishing on time and levels up at the right totals", () => {
    expect(taskXp({ priority: "high", due_at: iso("2026-03-12") }, NOW.toISOString())).toBe(20);
    expect(taskXp({ priority: "high", due_at: iso("2026-03-10") }, NOW.toISOString())).toBe(15);
    expect([1, 2, 3, 4].map(xpForLevel)).toEqual([0, 100, 250, 450]);
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100)).toMatchObject({ level: 2, percent: 0 });
  });
  it("keeps the achievement list identical to the database seed", () => {
    const sql = readFileSync("supabase/migrations/20260101000000_schema.sql", "utf8");
    const seeded = [...sql.matchAll(/^\s+\('([a-z_0-9]+)',\s*'([^']+)',\s*'([^']+)',\s*'([a-z]+)',\s*(\d+),\s*(\d+)\)/gm)].map((m) => ({ code: m[1], name: m[2], description: m[3], icon: m[4], xp: Number(m[5]) }));
    expect(ACHIEVEMENTS.map(({ code, name, description, icon, xp }) => ({ code, name, description, icon, xp }))).toEqual(seeded);
  });
});

describe("nudges and notifications", () => {
  it("talks about the task, never the person", () => {
    const nudges = detectNudges([task({ postponed_count: 3, estimate_minutes: 120 }), task({ last_activity_at: iso("2026-02-01") }), task()], NOW);
    expect(nudges.map((n) => n.kind)).toEqual(["postponed", "untouched"]);
    expect(nudges[0]!.message).toBe("You've postponed this three times. Would you like to split it into smaller steps?");
    expect(JSON.stringify(nudges)).not.toMatch(/lazy|procrastinat|failed|adhd|anxi|disorder/i);
  });
  it("respects each switch, produces stable keys and groups a pile of overdue work", () => {
    const run = (over = {}, n = 1) => buildNotifications({ now: NOW, prefs: prefs(over), tasks: Array.from({ length: n }, (_, i) => task({ id: `t${i}`, due_at: iso("2026-03-10") })), blocks: [], sessions: [] });
    expect(run().map((n) => n.kind)).toEqual(["overdue", "daily_plan"]);
    expect(run()).toEqual(run());
    expect(run({}, 6).filter((n) => n.kind === "overdue")).toHaveLength(1);
    expect(run({ notify_overdue: false, notify_daily_plan: false })).toEqual([]);
  });
});

describe("weekly review", () => {
  const facts = reviewFacts({ tasks: [done("2026-03-10T10:00:00Z", { title: "Ship it" }), done("2026-03-03"), done("2026-03-04"), done("2026-03-05")], focus_sessions: [session("2026-03-10T10:00:00Z", 75)], goals: [], task_dependencies: [], now: NOW, tz: "UTC", workingDays: WEEK });
  it("doesn't judge a part-finished week against a whole one", () => {
    expect(narrate(facts).patterns[0]).toBe("1 task so far, against 3 in the whole of last week, with 4 days to go.");
  });
  it("accepts its own wording and rejects invented figures", () => {
    const n = narrate(facts);
    expect(isGrounded(n, facts)).toBe(true);
    expect(isGrounded({ ...n, headline: "You focused for 1 h 15 min" }, facts)).toBe(true);
    expect(isGrounded({ ...n, headline: "You finished 47 tasks" }, facts)).toBe(false);
    expect(isGrounded({ ...n, patterns: ["Productivity rose 23%"] }, facts)).toBe(false);
    expect(isGrounded({ ...n, improvements: ["Try 25 minutes tomorrow"] }, facts)).toBe(true);
  });
});

it("ships a sample workspace that is consistent at any hour and in any zone", () => {
  for (const tz of ["UTC", "Asia/Kolkata", "America/Los_Angeles"])
    for (let day = 0; day < 7; day++)
      for (const hour of [0, 7, 13, 22]) {
        const now = new Date(Date.UTC(2026, 2, 9 + day, hour, 20));
        const s = demoSnapshot(now, tz);
        const label = `${tz} ${now.toISOString()}`;
        for (const t of s.tasks) if (t.completed_at) expect(t.completed_at <= now.toISOString() && t.created_at <= t.completed_at, `${label}: ${t.title}`).toBe(true);
        for (const l of s.productivity_logs) expect(l.occurred_at <= now.toISOString(), `${label}: ${l.dedupe_key}`).toBe(true);
        // Nothing earned may still show as locked.
        expect(newlyUnlocked(computeStats(s, { now, tz, workingDays: s.user_preferences[0]!.working_days }), new Set(s.user_achievements.map((a) => a.achievement_code))), label).toEqual([]);
      }
});
