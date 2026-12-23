import { describe, expect, it } from "vitest";
import { activeEnergy, FACTOR_MAX, rankTasks, scoreTask } from "@/core/engine/priority";
import type { TaskDependency } from "@/core/types";
import { iso, NOW, task, USER } from "../helpers/fixtures";

const ctx = (tasks: ReturnType<typeof task>[], dependencies: TaskDependency[] = []) => ({ now: NOW, tz: "UTC", tasks, dependencies });
const dep = (a: string, b: string): TaskDependency => ({ id: crypto.randomUUID(), user_id: USER, task_id: a, depends_on_id: b, created_at: NOW.toISOString() });

describe("priority engine", () => {
  it("is the plain sum of its factors and stays within 0 to 100", () => {
    const t = task({ priority: "critical", impact: 5, estimate_minutes: 20, due_at: iso("2026-03-10") });
    const s = scoreTask(t, { ...ctx([t]), energy: "medium" });
    expect(s.score).toBe(Math.round(s.factors.reduce((n, f) => n + f.points, 0)));
    expect(s.score).toBeLessThanOrEqual(100);
    for (const f of s.factors) expect(f.points).toBeLessThanOrEqual(FACTOR_MAX[f.key]);
    expect(Object.values(FACTOR_MAX).reduce((a, b) => a + b)).toBe(100);
  });

  it("never scores a later deadline above an earlier one", () => {
    const scores = [0.2, 1, 2, 3, 5, 7, 10, 14, 20, 30, 90].map((d) => {
      const t = task({ estimate_minutes: 90, due_at: new Date(NOW.getTime() + d * 86_400_000).toISOString() });
      return scoreTask(t, ctx([t])).factors[0]!.points;
    });
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it("gives the reason a person would give", () => {
    const a = task({ title: "Build", priority: "high", due_at: iso("2026-03-12T17:00:00Z") });
    const b = task({ title: "Ship" });
    const c = task({ title: "Tell people" });
    const [top] = rankTasks(ctx([a, b, c], [dep(b.id, a.id), dep(c.id, a.id)]));
    expect(top!.reason).toBe("Recommended because this task has high importance, is due tomorrow and unblocks 2 other tasks.");
  });

  it("holds back a blocked task until its prerequisite is finished", () => {
    const a = task({ title: "First", priority: "low" });
    const b = task({ title: "Second", priority: "critical", impact: 5, due_at: iso("2026-03-12") });
    expect(rankTasks(ctx([a, b], [dep(b.id, a.id)])).find((s) => s.task.id === b.id)).toMatchObject({ reason: "Waiting on “First”." });
    const finished = { ...a, status: "completed" as const, completed_at: NOW.toISOString() };
    expect(rankTasks(ctx([finished, b], [dep(b.id, a.id)]))[0]!.blockedBy).toEqual([]);
  });

  it("is deterministic and leaves out finished work", () => {
    const tasks = Array.from({ length: 12 }, (_, i) => task({ title: `T${i}`, status: i % 4 ? "todo" : "archived" }));
    const order = rankTasks(ctx(tasks)).map((s) => s.task.id);
    expect(rankTasks(ctx([...tasks].reverse())).map((s) => s.task.id)).toEqual(order);
    expect(order).toHaveLength(9);
  });

  it("forgets an energy level after eight hours", () => {
    const at = (h: number) => ({ current_energy: "high" as const, energy_set_at: new Date(NOW.getTime() - h * 3_600_000).toISOString() });
    expect(activeEnergy(at(7), NOW)).toBe("high");
    expect(activeEnergy(at(9), NOW)).toBeNull();
  });
});
