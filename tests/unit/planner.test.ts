import { describe, expect, it } from "vitest";
import { findConflicts, minutesOf, planDay, type PlanInput } from "@/core/engine/planner";
import { analyseRescue } from "@/core/engine/rescue";
import { atMinute } from "@/core/time";
import type { TaskDependency } from "@/core/types";
import { iso, NOW, prefs, task, USER } from "../helpers/fixtures";

const base = (over: Partial<PlanInput>): PlanInput => ({ day: "2026-03-11", now: NOW, prefs: prefs(), tasks: [], dependencies: [], events: [], ...over });
const dep = (a: string, b: string): TaskDependency => ({ id: crypto.randomUUID(), user_id: USER, task_id: a, depends_on_id: b, created_at: NOW.toISOString() });

/** Small seeded generator, so a failure can be reproduced. */
function random(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("day planner", () => {
  it("keeps every promise across 400 random days", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const r = random(seed);
      const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
      const tz = ["UTC", "Asia/Kolkata", "America/New_York", "Pacific/Auckland"][int(0, 3)]!;
      const start = int(0, 16) * 60;
      const p = prefs({ timezone: tz, work_start_min: start, work_end_min: Math.min(1440, start + int(1, 12) * 60), break_minutes: int(1, 30) });
      const now = atMinute("2026-03-11", int(0, 1439), tz);
      const events = Array.from({ length: int(0, 5) }, () => { const at = int(0, 1380); return { starts_at: atMinute("2026-03-11", at, tz).toISOString(), ends_at: atMinute("2026-03-11", at + int(5, 180), tz).toISOString() }; });
      const tasks = Array.from({ length: int(0, 12) }, () => task({ estimate_minutes: int(1, 80) * 5 }));
      const cap = r() < 0.5 ? int(15, 400) : undefined;
      const dependencies = tasks.slice(1).flatMap((t, i) => (r() < 0.3 ? [dep(t.id, tasks[i]!.id)] : []));
      const plan = planDay(base({ prefs: p, now, events, tasks, dependencies, minutesAvailable: cap }));

      const open = Math.max(atMinute("2026-03-11", p.work_start_min, tz).getTime(), now.getTime());
      const close = atMinute("2026-03-11", p.work_end_min, tz).getTime();
      let last = 0;
      for (const b of plan.blocks) {
        const [from, to] = [Date.parse(b.starts_at), Date.parse(b.ends_at)];
        expect(to, `seed ${seed}`).toBeGreaterThan(from);
        expect(from, `seed ${seed}: overlaps the block before`).toBeGreaterThanOrEqual(last);
        expect(from, `seed ${seed}: before work or in the past`).toBeGreaterThanOrEqual(open);
        expect(to, `seed ${seed}: past working hours`).toBeLessThanOrEqual(close);
        for (const e of events) expect(to <= Date.parse(e.starts_at) || from >= Date.parse(e.ends_at), `seed ${seed}: overlaps an event`).toBe(true);
        last = to;
      }
      const used = plan.blocks.reduce((n, b) => n + minutesOf(b), 0);
      if (cap !== undefined) expect(used, `seed ${seed}: over the limit`).toBeLessThanOrEqual(cap);
      expect(used).toBe(plan.scheduledMinutes + plan.breakMinutes);
      expect(new Set([...plan.blocks.flatMap((b) => b.task_id ?? []), ...plan.leftOut.map((l) => l.task_id)]).size, `seed ${seed}: every task is planned or explained`).toBe(tasks.length);
      for (const d of dependencies) {
        const first = plan.blocks.findIndex((b) => b.task_id === d.task_id);
        const needed = plan.blocks.findLastIndex((b) => b.task_id === d.depends_on_id);
        if (first >= 0) expect(needed >= 0 && needed < first, `seed ${seed}: dependency order`).toBe(true);
      }
    }
  });

  it("adds a break after ninety minutes and none at the end", () => {
    const plan = planDay(base({ tasks: [task({ estimate_minutes: 90, priority: "critical" }), task({ estimate_minutes: 60 })] }));
    expect(plan.blocks.map((b) => [b.kind, minutesOf(b)])).toEqual([["task", 90], ["break", 10], ["task", 60]]);
  });

  it("takes the break before a short task instead of cutting it in two", () => {
    const [long, short] = [task({ title: "long", estimate_minutes: 75, priority: "critical" }), task({ title: "short", estimate_minutes: 20, priority: "low" })];
    expect(planDay(base({ tasks: [long, short] })).blocks.map((b) => [b.title, minutesOf(b)])).toEqual([["long", 75], ["Break", 10], ["short", 20]]);
  });

  it("never leaves a sliver of work after a break", () => {
    expect(planDay(base({ tasks: [task({ estimate_minutes: 95 })] })).blocks.map(minutesOf)).toEqual([80, 10, 15]);
  });

  it("follows a suggested order but ignores ids it doesn't know", () => {
    const [a, b] = [task({ title: "a", priority: "critical" }), task({ title: "b", priority: "low" })];
    expect(planDay(base({ tasks: [a, b], order: ["made-up", b.id] })).blocks.map((x) => x.title)).toEqual(["b", "a"]);
  });

  it("plans nothing after hours or on a past day", () => {
    const tasks = [task()];
    expect(planDay(base({ tasks, now: new Date("2026-03-11T17:01:00Z") })).blocks).toEqual([]);
    expect(planDay(base({ tasks, day: "2026-03-10" })).blocks).toEqual([]);
  });

  it("finds overlaps but not back-to-back entries", () => {
    const at = (id: string, from: string, to: string) => ({ id, title: id, starts_at: iso(`2026-03-11T${from}:00Z`), ends_at: iso(`2026-03-11T${to}:00Z`) });
    expect(findConflicts([at("a", "09:00", "10:00"), at("b", "10:00", "11:00"), at("c", "10:30", "12:00")]).map((c) => [c.a.id, c.b.id])).toEqual([["b", "c"]]);
  });
});

describe("Task Rescue", () => {
  const analyse = (tasks: ReturnType<typeof task>[]) => analyseRescue({ now: NOW, prefs: prefs(), tasks, dependencies: [], events: [] });

  it("stays quiet when the work fits", () => {
    expect(analyse([task({ due_at: iso("2026-03-12T17:00:00Z") })])).toMatchObject({ atRisk: [], proposals: [] });
  });

  it("moves the least important work, later, onto a working day, and protects critical work", () => {
    const due_at = iso("2026-03-12T17:00:00Z");
    const critical = task({ title: "Critical", priority: "critical", estimate_minutes: 360, due_at });
    const low = task({ title: "Low", priority: "low", impact: 1, estimate_minutes: 400, due_at });
    const report = analyse([critical, low]);
    expect(report.atRisk.length).toBeGreaterThan(0);
    expect(report.proposals.map((p) => p.title)).toEqual(["Low"]);
    const to = new Date(report.proposals[0]!.to);
    expect(to.getTime()).toBeGreaterThan(Date.parse(due_at));
    expect([1, 2, 3, 4, 5]).toContain(to.getUTCDay());
  });

  it("gives overdue work a new date in the future", () => {
    const [p] = analyse([task({ due_at: iso("2026-03-09T17:00:00Z") })]).proposals;
    expect(Date.parse(p!.to)).toBeGreaterThan(NOW.getTime());
  });
});
