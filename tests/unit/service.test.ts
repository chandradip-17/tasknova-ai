import { describe, expect, it } from "vitest";
import { templatePlan } from "@/core/engine/template-planner";
import { analyse } from "@/core/engine/analytics";
import { checkTimer, elapsedMs, formatCountdown, pauseTimer, resumeTimer, sessionRecord, startTimer } from "@/core/focus-timer";
import { applyPatch } from "@/core/store";
import { execute } from "@/core/service";
import { harness, iso, NOW, rejects, task } from "../helpers/fixtures";

const later = (ms: number) => new Date(NOW.getTime() + ms);

describe("tasks", () => {
  it("creates a task with its subtasks and records it", async () => {
    const h = harness();
    const { id } = (await h.run("createTask", { title: "  Write intro ", subtasks: ["Outline", "Draft"], tags: ["Work", "work"] }))!;
    expect(h.s.tasks).toMatchObject([{ id, title: "Write intro", status: "todo", tags: ["work"], completed_at: null }]);
    expect(h.s.subtasks.map((s) => s.title)).toEqual(["Outline", "Draft"]);
    expect(h.s.productivity_logs).toMatchObject([{ kind: "task_created" }]);
  });

  it("completes once: undoing and redoing earns nothing more", async () => {
    const h = harness();
    const { id } = (await h.run("createTask", { title: "One", priority: "high" }))!;
    expect(await h.run("completeTask", { id })).toEqual({ xp: 15, unlocked: ["First Task"] });
    expect(h.s.tasks[0]).toMatchObject({ status: "completed", completed_at: NOW.toISOString() });
    expect(await h.run("completeTask", { id })).toBeNull();
    await h.run("moveTask", { id, status: "todo" });
    expect(h.s.tasks[0]!.completed_at).toBeNull();
    expect(await h.run("moveTask", { id, status: "completed" })).toEqual({ xp: 0, unlocked: [] });
    expect(h.s.productivity_logs.filter((l) => l.kind === "task_completed")).toHaveLength(1);
  });

  it("creates exactly one next occurrence of a repeating task", async () => {
    const h = harness();
    const { id } = (await h.run("createTask", { title: "Plan week", recurrence: "weekly", due_at: iso("2026-03-11T17:00:00Z"), subtasks: ["Look back"] }))!;
    await h.run("completeTask", { id });
    await h.run("moveTask", { id, status: "todo" });
    await h.run("completeTask", { id });
    const next = h.s.tasks.filter((t) => t.id !== id);
    expect(next).toMatchObject([{ title: "Plan week", status: "todo", due_at: "2026-03-18T17:00:00.000Z", source: "recurrence" }]);
    expect(h.s.subtasks.filter((s) => s.task_id === next[0]!.id)).toHaveLength(1);
  });

  it("counts postponing, but not moving a date earlier or accepting a rescue", async () => {
    const h = harness({ tasks: [task({ id: crypto.randomUUID(), due_at: iso("2026-03-12") })] });
    const id = h.s.tasks[0]!.id;
    await h.run("updateTask", { id, due_at: iso("2026-03-14") });
    await h.run("updateTask", { id, due_at: iso("2026-03-13") });
    await h.run("applyRescue", { moves: [{ task_id: id, to: iso("2026-03-20") }] });
    expect(h.s.tasks[0]).toMatchObject({ postponed_count: 1, due_at: "2026-03-20T00:00:00.000Z" });
  });

  it("refuses circular dependencies and bad input", async () => {
    const [a, b, c] = [task(), task(), task()];
    const h = harness({ tasks: [a, b, c] });
    await h.run("addDependency", { task_id: b.id, depends_on_id: a.id });
    await h.run("addDependency", { task_id: c.id, depends_on_id: b.id });
    await expect(h.run("addDependency", { task_id: a.id, depends_on_id: c.id })).rejects.toMatchObject(rejects("invalid"));
    await expect(h.run("createTask", { title: "   " })).rejects.toMatchObject({ message: "Give it a title" });
    await expect(h.run("createTask", { title: "x", estimate_minutes: 1 })).rejects.toMatchObject(rejects("invalid"));
    await expect(h.run("completeTask", { id: crypto.randomUUID() })).rejects.toMatchObject(rejects("not_found"));
    await expect(h.run("addAttachment", { kind: "link", task_id: a.id, url: "javascript:alert(1)" })).rejects.toMatchObject(rejects("invalid"));
    await expect(h.run("addAttachment", { kind: "file", task_id: a.id, name: "x", storage_path: "someone-else/x", mime_type: "", size_bytes: 1 })).rejects.toMatchObject(rejects("invalid"));
  });

  it("removes everything that belonged to a deleted task", async () => {
    const h = harness();
    const { id } = (await h.run("createTask", { title: "x", subtasks: ["y"] }))!;
    await h.run("addBlock", { task_id: id, starts_at: iso("2026-03-11T10:00:00Z"), ends_at: iso("2026-03-11T11:00:00Z") });
    await h.run("deleteTask", { id });
    expect([h.s.tasks, h.s.subtasks, h.s.schedule_blocks]).toEqual([[], [], []]);
    expect(h.s.productivity_logs[0]!.task_id).toBeNull();
  });

  it("returns a patch that reproduces the stored state", async () => {
    const h = harness();
    const before = h.s;
    const { patch } = await execute("createTask", { title: "x", subtasks: ["a"] }, h.ctx);
    expect(applyPatch(before, patch)).toEqual(h.s);
  });
});

describe("from goal to done", () => {
  it("saves nothing until approval, then links goal, milestones, tasks and order", async () => {
    const h = harness();
    const draft = templatePlan("Build a startup MVP in 14 days");
    expect(h.s.tasks).toEqual([]);
    const { goal_id, tasks } = await h.run("approvePlan", { draft, goal_text: "Build a startup MVP in 14 days", source: "engine" });
    expect(h.s.goals).toMatchObject([{ id: goal_id, source: "template", target_date: "2026-03-24" }]);
    expect(h.s.tasks).toHaveLength(tasks);
    expect(h.s.tasks.every((t) => t.goal_id === goal_id && h.s.milestones.some((m) => m.id === t.milestone_id) && t.status === "todo")).toBe(true);
    expect(h.s.task_dependencies.length).toBeGreaterThan(0);
  });

  it("leaves nothing behind when saving fails half way", async () => {
    const h = harness();
    const insert = h.store.insert.bind(h.store);
    h.store.insert = (async (table: never, rows: never, opts: never) => { if (table === "task_dependencies") throw new Error("offline"); return insert(table, rows, opts); }) as typeof h.store.insert;
    await expect(h.run("approvePlan", { draft: templatePlan("Learn Python"), source: "engine" })).rejects.toThrow("offline");
    expect([h.s.goals, h.s.milestones, h.s.projects, h.s.tasks]).toEqual([[], [], [], []]);
  });

  it("marks a milestone when its last task is done and a goal only when the person says so", async () => {
    const h = harness();
    await h.run("approvePlan", { draft: templatePlan("Learn Python in 10 days"), source: "engine" });
    const [m] = h.s.milestones;
    for (const t of h.s.tasks.filter((x) => x.milestone_id === m!.id)) await h.run("completeTask", { id: t.id });
    expect(h.s.milestones[0]!.completed_at).not.toBeNull();
    expect(h.s.user_achievements.map((a) => a.achievement_code)).toContain("milestone_done");
    expect(h.s.goals[0]!.status).toBe("active");
    expect(await h.run("completeGoal", { id: h.s.goals[0]!.id })).toMatchObject({ xp: 100, unlocked: ["Goal Crusher"] });
  });

  it("gives no goal points for a goal without work in it", async () => {
    const h = harness();
    const { id } = await h.run("createGoal", { title: "Easy points" });
    expect(await h.run("completeGoal", { id })).toMatchObject({ xp: 0 });
  });
});

describe("day planning", () => {
  it("replans from now on and keeps the block in progress", async () => {
    const h = harness({ tasks: [task({ title: "A", estimate_minutes: 60, priority: "critical" }), task({ title: "B", estimate_minutes: 60 })] });
    await h.run("planDay", { day: "2026-03-11" });
    h.at("2026-03-11T09:30:00Z");
    await h.run("planDay", { day: "2026-03-11" });
    const blocks = h.s.schedule_blocks.filter((b) => b.kind === "task").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    expect(blocks.map((b) => [b.title, b.starts_at.slice(11, 16)])).toEqual([["A", "09:00"], ["B", "10:00"]]);
    expect(h.s.productivity_logs.filter((l) => l.kind === "day_planned")).toHaveLength(1);
  });
  it("says so when the day has no room", async () => {
    const h = harness({ tasks: [task()] });
    h.at("2026-03-11T20:00:00Z");
    await expect(h.run("planDay", { day: "2026-03-11" })).rejects.toMatchObject(rejects("invalid"));
  });
});

describe("focus tracking", () => {
  it("counts paused time as paused and survives a sleeping laptop", () => {
    let t = startTimer(0, { phase: "focus", task_id: null, minutes: 25 });
    t = pauseTimer(t, 10 * 60_000);
    expect(elapsedMs(t, 60 * 60_000)).toBe(10 * 60_000);
    t = resumeTimer(t, 60 * 60_000);
    expect(checkTimer(t, 74 * 60_000)).toEqual({ state: "running" });
    expect(checkTimer(t, 75 * 60_000)).toEqual({ state: "done" });
    expect(checkTimer(t, 300 * 60_000)).toEqual({ state: "unattended" });
    expect(sessionRecord(t, 300 * 60_000)).toMatchObject({ actual_seconds: 1500, status: "completed" });
    expect([formatCountdown(61_000), formatCountdown(3_600_000)]).toEqual(["01:01", "1:00:00"]);
  });
  it("records a session cut short with its real length", () => {
    const t = startTimer(0, { phase: "focus", task_id: null, minutes: 25 });
    expect(sessionRecord(t, 6 * 60_000)).toMatchObject({ actual_seconds: 360, status: "abandoned" });
    expect(sessionRecord(t, 6 * 60_000, { taskDone: true }).status).toBe("completed");
    expect(sessionRecord(t, 2 * 60_000, { taskDone: true }).status).toBe("abandoned");
  });

  const log = (over = {}) => ({ id: crypto.randomUUID(), task_id: null, planned_minutes: 25, actual_seconds: 1500, started_at: NOW.toISOString(), status: "completed" as const, ...over });

  it("reaches analytics with exactly the seconds focused, once", async () => {
    const t = task();
    const h = harness({ tasks: [t] });
    h.at(later(25 * 60_000));
    const entry = log({ task_id: t.id });
    expect(await h.run("logFocus", entry)).toMatchObject({ xp: 5 });
    expect(await h.run("logFocus", entry)).toMatchObject({ xp: 0 });
    expect(h.s.focus_sessions).toHaveLength(1);
    expect(h.s.tasks[0]!.status).toBe("in_progress");
    expect(analyse({ ...h.s, now: h.ctx.now, tz: "UTC", workingDays: [1, 2, 3, 4, 5] })).toMatchObject({ focusMinutes: 25, focusSessions: 1 });
  });
  it("rejects a session longer than the time that passed", async () => {
    const h = harness();
    h.at(later(60_000));
    await expect(h.run("logFocus", log())).rejects.toMatchObject(rejects("invalid"));
  });
  it("gives no points for an unfinished session", async () => {
    const h = harness();
    h.at(later(25 * 60_000));
    expect(await h.run("logFocus", log({ status: "abandoned", actual_seconds: 300 }))).toMatchObject({ xp: 0 });
  });
});

describe("settings, calendar and rewards", () => {
  it("requires a workable day and a real time zone", async () => {
    const h = harness();
    await expect(h.run("updatePreferences", { work_start_min: 1000 })).rejects.toMatchObject(rejects("invalid"));
    await expect(h.run("updatePreferences", { timezone: "Mars/Base" })).rejects.toMatchObject(rejects("invalid"));
    await expect(h.run("updatePreferences", { working_days: [] })).rejects.toMatchObject(rejects("invalid"));
    await h.run("updatePreferences", { timezone: "Asia/Kolkata", onboarded: true });
    expect(h.s.user_preferences[0]).toMatchObject({ timezone: "Asia/Kolkata", onboarded_at: NOW.toISOString() });
  });
  it("imports a calendar twice without duplicates", async () => {
    const h = harness();
    const events = [{ title: "Lecture", starts_at: iso("2026-03-12T10:00:00Z"), ends_at: iso("2026-03-12T11:00:00Z"), external_id: "x" }];
    expect(await h.run("importEvents", { events })).toEqual({ imported: 1, duplicates: 0 });
    expect(await h.run("importEvents", { events })).toEqual({ imported: 0, duplicates: 1 });
  });
  it("won't pay out an unfinished challenge", async () => {
    await expect(harness().run("claimChallenge", {})).rejects.toMatchObject(rejects("invalid"));
  });
  it("creates each notification once", async () => {
    const h = harness({ tasks: [task({ due_at: iso("2026-03-10") })] });
    await h.run("syncNotifications", {});
    const n = h.s.notifications.length;
    await h.run("syncNotifications", {});
    expect(n).toBeGreaterThan(0);
    expect(h.s.notifications).toHaveLength(n);
  });
});
