import { execute, type Ctx, type OpInput, type OpName } from "@/core/service";
import { MemoryStore } from "@/core/store";
import { emptySnapshot, type Preferences, type Snapshot, type Task } from "@/core/types";

export const USER = "11111111-1111-4111-8111-111111111111";
/** A Wednesday, 09:00 UTC. */
export const NOW = new Date("2026-03-11T09:00:00.000Z");
export const iso = (s: string) => new Date(s).toISOString();

export const prefs = (over: Partial<Preferences> = {}): Preferences => ({
  user_id: USER, primary_goal: "", work_start_min: 540, work_end_min: 1020, working_days: [1, 2, 3, 4, 5], theme: "system", timezone: "UTC", focus_minutes: 25, break_minutes: 10,
  current_energy: null, energy_set_at: null, notify_deadlines: true, notify_overdue: true, notify_daily_plan: true, notify_focus: true, notify_achievements: true, notify_push: false, notify_email: false,
  onboarded_at: null, created_at: iso("2026-01-01"), updated_at: iso("2026-01-01"), ...over,
});

export const task = (over: Partial<Task> = {}): Task => ({
  id: crypto.randomUUID(), user_id: USER, goal_id: null, milestone_id: null, project_id: null, title: "A task", description: "", status: "todo", priority: "medium", impact: 3, energy: "medium",
  estimate_minutes: 30, due_at: null, tags: [], recurrence: "none", position: 0, postponed_count: 0, source: "manual", last_activity_at: NOW.toISOString(), completed_at: null,
  created_at: iso("2026-03-01"), updated_at: iso("2026-03-01"), ...over,
});

export function workspace(over: Partial<Snapshot> = {}): Snapshot {
  return { ...emptySnapshot(), profiles: [{ id: USER, display_name: "Test", headline: "", created_at: iso("2026-01-01"), updated_at: iso("2026-01-01") }], user_preferences: [prefs()], ...over };
}

/** The real service over the in-memory store, with a clock the test controls. */
export function harness(over: Partial<Snapshot> = {}) {
  const store = new MemoryStore(workspace(over));
  const ctx: Ctx = { store, userId: USER, now: NOW };
  return {
    store, ctx,
    get s() { return store.snapshot; },
    at(when: string | Date) { ctx.now = new Date(when); },
    run: <K extends OpName>(op: K, input: OpInput<K>) => execute(op, input, ctx).then((r) => r.data),
  };
}
export const rejects = (code: string) => ({ code, name: "AppError" });
