import "server-only";
import { z } from "zod";
import type { NovaContext } from "@/core/nova";
import { isValidTimeZone } from "@/core/time";
import { ENERGIES, PRIORITIES, RECURRENCES, STATUSES } from "@/core/types";

const iso = z.iso.datetime({ offset: true });
const text = (n: number) => z.string().max(n);
const base = { id: z.uuid(), user_id: z.uuid(), created_at: iso };

/** Shape and size limits for a demo workspace arriving from the browser. */
export const DemoContextSchema = z.object({
  tasks: z.array(z.object({
    ...base, updated_at: iso, goal_id: z.uuid().nullable(), milestone_id: z.uuid().nullable(), project_id: z.uuid().nullable(), title: text(300), description: text(8000),
    status: z.enum(STATUSES), priority: z.enum(PRIORITIES), impact: z.number().min(1).max(5), energy: z.enum(ENERGIES), estimate_minutes: z.number().min(5).max(2400), due_at: iso.nullable(),
    tags: z.array(text(30)).max(12), recurrence: z.enum(RECURRENCES), position: z.number(), postponed_count: z.number().min(0), source: z.enum(["manual", "ai", "template", "recurrence"]), last_activity_at: iso, completed_at: iso.nullable(),
  })).max(500),
  goals: z.array(z.object({ ...base, updated_at: iso, title: text(200), description: text(4000), category: text(40), target_date: z.iso.date().nullable(), status: z.enum(["active", "completed", "archived"]), source: z.enum(["manual", "ai", "template"]), completed_at: iso.nullable() })).max(100),
  task_dependencies: z.array(z.object({ ...base, task_id: z.uuid(), depends_on_id: z.uuid() })).max(1000),
  subtasks: z.array(z.object({ ...base, updated_at: iso, task_id: z.uuid(), title: text(300), done: z.boolean(), position: z.number() })).max(1000),
  calendar_events: z.array(z.object({ ...base, title: text(300), starts_at: iso, ends_at: iso, source: z.enum(["manual", "ics"]), external_id: text(300).nullable() })).max(600),
  schedule_blocks: z.array(z.object({ ...base, task_id: z.uuid().nullable(), kind: z.enum(["task", "break"]), title: text(300), starts_at: iso, ends_at: iso })).max(600),
  focus_sessions: z.array(z.object({ ...base, task_id: z.uuid().nullable(), planned_minutes: z.number(), actual_seconds: z.number(), status: z.enum(["completed", "abandoned"]), started_at: iso, ended_at: iso })).max(1000),
  user_preferences: z.array(z.object({
    user_id: z.uuid(), created_at: iso, updated_at: iso, primary_goal: text(200), work_start_min: z.number().int().min(0).max(1439), work_end_min: z.number().int().min(1).max(1440), working_days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    theme: z.enum(["system", "light", "dark"]), timezone: text(64).refine(isValidTimeZone), focus_minutes: z.number().min(5).max(120), break_minutes: z.number().min(1).max(60), current_energy: z.enum(ENERGIES).nullable(), energy_set_at: iso.nullable(),
    notify_deadlines: z.boolean(), notify_overdue: z.boolean(), notify_daily_plan: z.boolean(), notify_focus: z.boolean(), notify_achievements: z.boolean(), notify_push: z.boolean(), notify_email: z.boolean(), onboarded_at: iso.nullable(),
  })).length(1),
}) satisfies z.ZodType<NovaContext>;
