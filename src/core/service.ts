import { z } from "zod";
import { computeStats, CHALLENGE_XP, focusXp, GOAL_XP, newlyUnlocked, taskXp, weeklyChallenge } from "./engine/gamification";
import { buildNotifications } from "./engine/notifications";
import { minutesOf, planDay } from "./engine/planner";
import { activeEnergy } from "./engine/priority";
import { nextDue } from "./engine/recurrence";
import { dueDate, PlanDraftSchema, sanitisePlan } from "./plan";
import { clip } from "./text";
import { AppError, recordingStore, type Patch, type Store } from "./store";
import { addDays, dayKey, isValidTimeZone } from "./time";
import {
  COLORS, ENERGIES, PRIORITIES, RECURRENCES, STATUSES,
  type LogKind, type Milestone, type Preferences, type Project, type Subtask, type Task, type TaskDependency,
} from "./types";

/**
 * Every way the workspace can change. Each operation is a Zod schema plus a
 * handler; the HTTP route and demo mode both go through `execute`, so validation
 * and behaviour are identical in both.
 */
export interface Ctx {
  store: Store;
  userId: string;
  now: Date;
}

const id = z.uuid();
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s).toISOString());
const day = z.iso.date();
const title = z.string().trim().min(1, "Give it a title").max(300);
const tags = z.array(z.string().trim().toLowerCase().min(1).max(30)).max(12).transform((t) => [...new Set(t)]);

const taskFields = {
  title,
  description: z.string().max(8000),
  priority: z.enum(PRIORITIES),
  impact: z.number().int().min(1).max(5),
  energy: z.enum(ENERGIES),
  estimate_minutes: z.number().int().min(5).max(2400),
  due_at: instant.nullable(),
  tags,
  recurrence: z.enum(RECURRENCES),
  goal_id: id.nullable(),
  milestone_id: id.nullable(),
  project_id: id.nullable(),
};
const some = <T extends z.ZodRawShape>(shape: T) => z.object(shape).partial();

function op<S extends z.ZodType, R>(schema: S, run: (ctx: Ctx, input: z.output<S>) => Promise<R>) {
  return { schema, run };
}

export const ops = {
  // ── People ────────────────────────────────────────────────────────────────
  updateProfile: op(some({ display_name: z.string().trim().max(80), headline: z.string().trim().max(160) }), async (c, input) => {
    await c.store.update("profiles", c.userId, input);
  }),

  updatePreferences: op(
    some({
      primary_goal: z.string().trim().max(200),
      work_start_min: z.number().int().min(0).max(1439),
      work_end_min: z.number().int().min(1).max(1440),
      working_days: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one working day").max(7).transform((d) => [...new Set(d)].sort()),
      theme: z.enum(["system", "light", "dark"]),
      timezone: z.string().max(64).refine(isValidTimeZone, "Unknown time zone"),
      focus_minutes: z.number().int().min(5).max(120),
      break_minutes: z.number().int().min(1).max(60),
      notify_deadlines: z.boolean(), notify_overdue: z.boolean(), notify_daily_plan: z.boolean(), notify_focus: z.boolean(),
      notify_achievements: z.boolean(), notify_push: z.boolean(), notify_email: z.boolean(),
      onboarded: z.literal(true),
    }),
    async (c, { onboarded, ...input }) => {
      const prefs = await preferences(c);
      if ((input.work_end_min ?? prefs.work_end_min) - (input.work_start_min ?? prefs.work_start_min) < 60)
        throw new AppError("invalid", "Your working day needs to be at least an hour long.");
      await c.store.update("user_preferences", c.userId, { ...input, ...(onboarded ? { onboarded_at: c.now.toISOString() } : {}) });
    },
  ),

  setEnergy: op(z.object({ energy: z.enum(ENERGIES).nullable() }), async (c, { energy }) => {
    await c.store.update("user_preferences", c.userId, { current_energy: energy, energy_set_at: energy ? c.now.toISOString() : null });
  }),

  // ── Tasks ─────────────────────────────────────────────────────────────────
  createTask: op(
    z.object({ id: id.optional(), title, status: z.enum(["backlog", "todo", "in_progress"]).optional(), subtasks: z.array(title).max(30).optional() }).extend(some(taskFields).omit({ title: true }).shape),
    async (c, { subtasks, ...input }) => {
      const task = newTask(c, input);
      const [saved] = await c.store.insert("tasks", [task]);
      await c.store.insert("subtasks", (subtasks ?? []).map((t, i) => newSubtask(c, task.id, t, i)));
      await log(c, "task_created", `create:${task.id}`, { task_id: task.id });
      return { id: saved!.id };
    },
  ),

  updateTask: op(z.object({ id }).extend(some(taskFields).shape), async (c, { id: taskId, ...change }) => {
    const task = await find(c, "tasks", taskId);
    const patch: Partial<Task> = { ...change, last_activity_at: c.now.toISOString() };
    if (change.due_at && task.due_at && change.due_at > task.due_at && !task.completed_at) {
      patch.postponed_count = task.postponed_count + 1;
      await log(c, "task_postponed", `postpone:${taskId}:${patch.postponed_count}`, { task_id: taskId, meta: { from: task.due_at, to: change.due_at } });
    }
    await c.store.update("tasks", taskId, patch);
  }),

  moveTask: op(z.object({ id, status: z.enum(STATUSES), position: z.number().finite().optional() }), async (c, { id: taskId, status, position }) => {
    const task = await find(c, "tasks", taskId);
    if (status === "completed" && task.status !== "completed") return complete(c, task, position);
    const reopening = task.status === "completed" && status !== "completed";
    await c.store.update("tasks", taskId, {
      status, ...(position === undefined ? {} : { position }), last_activity_at: c.now.toISOString(),
      // Archiving finished work keeps its completion date, so history stays true.
      ...(reopening && status !== "archived" ? { completed_at: null } : {}),
      ...(task.status === "archived" && status !== "completed" && status !== "archived" ? { completed_at: null } : {}),
    });
    if (reopening && status !== "archived" && task.milestone_id) await c.store.update("milestones", task.milestone_id, { completed_at: null });
    return null;
  }),

  completeTask: op(z.object({ id }), async (c, input) => {
    const task = await find(c, "tasks", input.id);
    return task.status === "completed" ? null : complete(c, task);
  }),

  deleteTask: op(z.object({ id }), async (c, input) => {
    await find(c, "tasks", input.id);
    await c.store.remove("tasks", [input.id]);
  }),

  addSubtasks: op(z.object({ task_id: id, titles: z.array(title).min(1).max(20) }), async (c, { task_id, titles }) => {
    await find(c, "tasks", task_id);
    const existing = await c.store.list("subtasks", { eq: { task_id } });
    const from = Math.max(-1, ...existing.map((s) => s.position)) + 1;
    await c.store.insert("subtasks", titles.map((t, i) => newSubtask(c, task_id, t, from + i)));
    await touch(c, task_id);
  }),

  updateSubtask: op(z.object({ id, done: z.boolean().optional(), title: title.optional() }), async (c, { id: subId, ...change }) => {
    const saved = await c.store.update("subtasks", subId, change);
    await touch(c, saved.task_id);
  }),

  deleteSubtask: op(z.object({ id }), async (c, input) => c.store.remove("subtasks", [input.id])),

  addDependency: op(z.object({ task_id: id, depends_on_id: id }), async (c, { task_id, depends_on_id }) => {
    if (task_id === depends_on_id) throw new AppError("invalid", "A task can't wait on itself.");
    const [edges] = await Promise.all([c.store.list("task_dependencies"), find(c, "tasks", task_id), find(c, "tasks", depends_on_id)]);
    const seen = new Set<string>();
    const reaches = (from: string): boolean => from === task_id || (!seen.has(from) && !!seen.add(from) && edges.some((e) => e.task_id === from && reaches(e.depends_on_id)));
    if (reaches(depends_on_id)) throw new AppError("invalid", "That would make the two tasks wait on each other.");
    await c.store.insert("task_dependencies", [newDependency(c, task_id, depends_on_id)], { ignoreDuplicates: ["task_id", "depends_on_id"] });
  }),

  removeDependency: op(z.object({ id }), async (c, input) => c.store.remove("task_dependencies", [input.id])),

  addAttachment: op(
    z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("link"), task_id: id, name: z.string().trim().max(200).optional(), url: z.url({ protocol: /^https?$/ }).max(2000) }),
      z.object({ kind: z.literal("file"), task_id: id, name: z.string().trim().min(1).max(200), storage_path: z.string().min(1).max(1_500_000), mime_type: z.string().max(120), size_bytes: z.number().int().min(0).max(10_485_760) }),
    ]),
    async (c, input) => {
      await find(c, "tasks", input.task_id);
      // Files live in the owner's own folder; demo mode keeps small files inline instead.
      if (input.kind === "file" && !input.storage_path.startsWith(`${c.userId}/`) && !input.storage_path.startsWith("data:")) throw new AppError("invalid", "That file isn't in your storage.");
      const base = { id: crypto.randomUUID(), user_id: c.userId, task_id: input.task_id, created_at: c.now.toISOString() };
      await c.store.insert("attachments", [
        input.kind === "link"
          ? { ...base, kind: "link", name: input.name || new URL(input.url).hostname, url: input.url, storage_path: null, mime_type: null, size_bytes: null }
          : { ...base, kind: "file", name: input.name, url: null, storage_path: input.storage_path, mime_type: input.mime_type, size_bytes: input.size_bytes },
      ]);
    },
  ),

  deleteAttachment: op(z.object({ id }), async (c, input) => c.store.remove("attachments", [input.id])),

  // ── Goals & projects ──────────────────────────────────────────────────────
  createGoal: op(z.object({ title: title.max(200), description: z.string().max(4000).default(""), category: z.string().max(40).default("personal"), target_date: day.nullable().default(null) }), async (c, input) => {
    const at = c.now.toISOString();
    const goalId = crypto.randomUUID();
    await c.store.insert("goals", [{ id: goalId, user_id: c.userId, ...input, status: "active", source: "manual", completed_at: null, created_at: at, updated_at: at }]);
    return { id: goalId };
  }),

  updateGoal: op(z.object({ id }).extend(some({ title: title.max(200), description: z.string().max(4000), target_date: day.nullable(), status: z.enum(["active", "archived"]) }).shape), async (c, { id: goalId, ...change }) => {
    await c.store.update("goals", goalId, { ...change, ...(change.status === "active" ? { completed_at: null } : {}) });
  }),

  completeGoal: op(z.object({ id }), async (c, input) => {
    const goal = await find(c, "goals", input.id);
    if (goal.status === "completed") return null;
    await c.store.update("goals", goal.id, { status: "completed", completed_at: c.now.toISOString() });
    const tasks = await c.store.list("tasks", { eq: { goal_id: goal.id } });
    // A goal earns XP only when real work was finished under it.
    const earned = tasks.filter((t) => t.completed_at).length >= 3 && (await log(c, "goal_completed", `goal:${goal.id}`, { xp: GOAL_XP })) ? GOAL_XP : 0;
    return { xp: earned, unlocked: await award(c) };
  }),

  deleteGoal: op(z.object({ id, with_tasks: z.boolean().default(false) }), async (c, input) => {
    if (input.with_tasks) await c.store.remove("tasks", (await c.store.list("tasks", { eq: { goal_id: input.id } })).map((t) => t.id));
    await c.store.remove("goals", [input.id]);
  }),

  /** Saves a plan the user has reviewed. The draft is untrusted here too, so it's sanitised again. */
  approvePlan: op(z.object({ draft: PlanDraftSchema, goal_text: z.string().max(1000).default(""), source: z.enum(["claude", "engine"]) }), async (c, input) => {
    const prefs = await preferences(c);
    const today = dayKey(c.now, prefs.timezone);
    const { plan, taskCount } = sanitisePlan(input.draft, prefs, today);
    if (!taskCount) throw new AppError("invalid", "Keep at least one task in the plan.");

    const at = c.now.toISOString();
    const source = input.source === "claude" ? ("ai" as const) : ("template" as const);
    const goalId = crypto.randomUUID();
    const project: Project = { id: crypto.randomUUID(), user_id: c.userId, goal_id: goalId, name: clip(plan.title, 120), description: "", color: COLORS[taskCount % COLORS.length]!, archived_at: null, created_at: at, updated_at: at };
    const milestones: Milestone[] = plan.phases.map((p, i) => ({
      id: crypto.randomUUID(), user_id: c.userId, goal_id: goalId, title: p.title, description: p.description, position: i,
      start_date: addDays(today, p.start_day - 1), target_date: addDays(today, p.end_day - 1), completed_at: null, created_at: at, updated_at: at,
    }));
    const ids = new Map(plan.phases.flatMap((p) => p.tasks.map((t) => [t.key, crypto.randomUUID()] as const)));
    let position = c.now.getTime();
    const tasks = plan.phases.flatMap((p, i) =>
      p.tasks.map((t) =>
        newTask(c, {
          id: ids.get(t.key)!, title: t.title, description: t.description, priority: t.priority, impact: t.impact, energy: t.energy, estimate_minutes: t.estimate_minutes,
          due_at: dueDate(today, t.due_day, prefs), goal_id: goalId, milestone_id: milestones[i]!.id, project_id: project.id, tags: [plan.category], source, position: position++,
        }),
      ),
    );
    const edges: TaskDependency[] = plan.phases.flatMap((p) => p.tasks.flatMap((t) => t.depends_on.map((k) => newDependency(c, ids.get(t.key)!, ids.get(k)!))));

    try {
      await c.store.insert("goals", [{ id: goalId, user_id: c.userId, title: plan.title, description: input.goal_text || plan.summary, category: plan.category, target_date: addDays(today, plan.total_days - 1), status: "active", source, completed_at: null, created_at: at, updated_at: at }]);
      await c.store.insert("projects", [project]);
      await c.store.insert("milestones", milestones);
      await c.store.insert("tasks", tasks);
      await c.store.insert("task_dependencies", edges);
    } catch (error) {
      // All or nothing: a half-saved plan is worse than none.
      await c.store.remove("tasks", tasks.map((t) => t.id)).catch(() => {});
      await c.store.remove("projects", [project.id]).catch(() => {});
      await c.store.remove("goals", [goalId]).catch(() => {});
      throw error;
    }
    return { goal_id: goalId, tasks: tasks.length };
  }),

  createProject: op(z.object({ name: z.string().trim().min(1).max(120), color: z.enum(COLORS).default("violet"), goal_id: id.nullable().default(null) }), async (c, input) => {
    const at = c.now.toISOString();
    const projectId = crypto.randomUUID();
    await c.store.insert("projects", [{ id: projectId, user_id: c.userId, description: "", archived_at: null, created_at: at, updated_at: at, ...input }]);
    return { id: projectId };
  }),

  deleteProject: op(z.object({ id }), async (c, input) => c.store.remove("projects", [input.id])),

  // ── Time ──────────────────────────────────────────────────────────────────
  /** Rebuilds a day from now on. Blocks already started are left alone. */
  planDay: op(z.object({ day, minutes: z.number().int().min(15).max(960).nullable().default(null), order: z.array(id).max(200).default([]), only: z.array(id).max(200).optional() }), async (c, input) => {
    const prefs = await preferences(c);
    const [tasks, dependencies, events, blocks] = await Promise.all([
      c.store.list("tasks"), c.store.list("task_dependencies"), c.store.list("calendar_events"), c.store.list("schedule_blocks"),
    ]);
    const today = blocks.filter((b) => dayKey(b.starts_at, prefs.timezone) === input.day);
    const kept = today.filter((b) => Date.parse(b.starts_at) <= c.now.getTime());
    const running = kept.filter((b) => Date.parse(b.ends_at) > c.now.getTime());
    const plan = planDay({
      day: input.day, now: c.now, prefs, dependencies, energy: activeEnergy(prefs, c.now), order: input.order, only: input.only,
      tasks: tasks.filter((t) => !running.some((b) => b.task_id === t.id)), events: [...events, ...running], minutesAvailable: input.minutes ?? undefined,
    });
    if (!plan.blocks.length) throw new AppError("invalid", "There's no free working time left on that day, or nothing that fits in it.");
    await c.store.remove("schedule_blocks", today.filter((b) => !kept.includes(b)).map((b) => b.id));
    await c.store.insert("schedule_blocks", plan.blocks.map((b) => ({ id: crypto.randomUUID(), user_id: c.userId, created_at: c.now.toISOString(), ...b })));
    await log(c, "day_planned", `plan:${input.day}`, { xp: 5 });
    return { scheduled: plan.scheduledMinutes, left_out: plan.leftOut.length, unlocked: await award(c) };
  }),

  addBlock: op(z.object({ task_id: id, starts_at: instant, ends_at: instant }), async (c, input) => {
    const task = await find(c, "tasks", input.task_id);
    assertSpan(input, 960);
    await c.store.insert("schedule_blocks", [{ id: crypto.randomUUID(), user_id: c.userId, kind: "task", title: task.title, created_at: c.now.toISOString(), ...input }]);
  }),

  moveBlock: op(z.object({ id, starts_at: instant, ends_at: instant }), async (c, { id: blockId, ...span }) => {
    assertSpan(span, 960);
    await c.store.update("schedule_blocks", blockId, span);
  }),

  deleteBlocks: op(z.object({ ids: z.array(id).min(1).max(100) }), async (c, input) => c.store.remove("schedule_blocks", input.ids)),

  addEvent: op(z.object({ title, starts_at: instant, ends_at: instant }), async (c, input) => {
    assertSpan(input, 1440);
    await c.store.insert("calendar_events", [{ id: crypto.randomUUID(), user_id: c.userId, source: "manual", external_id: null, created_at: c.now.toISOString(), ...input }]);
  }),

  deleteEvent: op(z.object({ id }), async (c, input) => c.store.remove("calendar_events", [input.id])),

  importEvents: op(z.object({ events: z.array(z.object({ title, starts_at: instant, ends_at: instant, external_id: z.string().min(1).max(300) })).min(1).max(500) }), async (c, { events }) => {
    const rows = events.filter((e) => e.ends_at > e.starts_at).map((e) => ({ id: crypto.randomUUID(), user_id: c.userId, source: "ics" as const, created_at: c.now.toISOString(), ...e }));
    const saved = await c.store.insert("calendar_events", rows, { ignoreDuplicates: ["user_id", "external_id"] });
    return { imported: saved.length, duplicates: rows.length - saved.length };
  }),

  /** Applies only the moves the user ticked. Doesn't count as postponing: agreeing to a realistic date is progress. */
  applyRescue: op(z.object({ moves: z.array(z.object({ task_id: id, to: instant })).min(1).max(50) }), async (c, { moves }) => {
    for (const m of moves) {
      if (Date.parse(m.to) <= c.now.getTime()) throw new AppError("invalid", "New deadlines must be in the future.");
      await c.store.update("tasks", m.task_id, { due_at: m.to, last_activity_at: c.now.toISOString() });
    }
  }),

  // ── Focus ─────────────────────────────────────────────────────────────────
  logFocus: op(
    z.object({ id, task_id: id.nullable(), planned_minutes: z.number().int().min(1).max(180), actual_seconds: z.number().int().min(0).max(10_800), started_at: instant, status: z.enum(["completed", "abandoned"]) }),
    async (c, input) => {
      const elapsed = (c.now.getTime() - Date.parse(input.started_at)) / 1000;
      if (elapsed < 0 || input.actual_seconds > elapsed + 5) throw new AppError("invalid", "The session is longer than the time that has passed.");
      const task = input.task_id ? ((await c.store.list("tasks", { eq: { id: input.task_id } }))[0] ?? null) : null;
      const [saved] = await c.store.insert("focus_sessions", [{ ...input, task_id: task?.id ?? null, user_id: c.userId, ended_at: c.now.toISOString(), created_at: c.now.toISOString() }], { ignoreDuplicates: ["id"] });
      if (!saved) return { xp: 0, unlocked: [] as string[] }; // a retry of a session already stored
      if (task && (task.status === "todo" || task.status === "backlog")) await c.store.update("tasks", task.id, { status: "in_progress", last_activity_at: c.now.toISOString() });
      else if (task) await touch(c, task.id);
      if (input.status !== "completed") return { xp: 0, unlocked: [] as string[] };

      const { timezone } = await preferences(c);
      const today = dayKey(c.now, timezone);
      const logs = await c.store.list("productivity_logs", { eq: { kind: "focus_completed" }, gte: { column: "occurred_at", value: new Date(c.now.getTime() - 2 * 86_400_000).toISOString() } });
      const minutes = Math.floor(input.actual_seconds / 60);
      const xp = focusXp(minutes, logs.filter((l) => dayKey(l.occurred_at, timezone) === today).reduce((n, l) => n + l.minutes, 0));
      await log(c, "focus_completed", `focus:${input.id}`, { task_id: task?.id ?? null, xp, minutes });
      return { xp, unlocked: await award(c) };
    },
  ),

  // ── Motivation & notifications ────────────────────────────────────────────
  claimChallenge: op(z.object({}), async (c) => {
    const { timezone } = await preferences(c);
    const challenge = weeklyChallenge(await statsInput(c), c.now, timezone);
    if (!challenge.done) throw new AppError("invalid", "This week's challenge isn't finished yet.");
    const fresh = await log(c, "challenge", challenge.key, { xp: CHALLENGE_XP });
    return { xp: fresh ? CHALLENGE_XP : 0 };
  }),

  syncNotifications: op(z.object({}), async (c) => {
    const prefs = await preferences(c);
    const since = { column: "ends_at" as const, value: new Date(c.now.getTime() - 2 * 86_400_000).toISOString() };
    const [tasks, blocks, sessions] = await Promise.all([
      c.store.list("tasks"), c.store.list("schedule_blocks", { gte: since }), c.store.list("focus_sessions", { gte: { column: "ended_at", value: since.value } }),
    ]);
    const drafts = buildNotifications({ now: c.now, prefs, tasks, blocks, sessions });
    await c.store.insert("notifications", drafts.map((d) => ({ id: crypto.randomUUID(), user_id: c.userId, read_at: null, delivered_at: null, created_at: c.now.toISOString(), ...d })), { ignoreDuplicates: ["user_id", "dedupe_key"] });
  }),

  readNotifications: op(z.object({ ids: z.array(id).min(1).max(200) }), async (c, { ids }) => {
    for (const n of ids) await c.store.update("notifications", n, { read_at: c.now.toISOString() });
  }),

  // ── NOVA history ──────────────────────────────────────────────────────────
  saveExchange: op(
    z.object({ conversation_id: id.nullable(), user: z.string().trim().min(1).max(4000), assistant: z.string().min(1).max(12000), actions: z.array(z.unknown()).max(5), source: z.enum(["claude", "engine"]) }),
    async (c, input) => {
      const at = c.now.toISOString();
      let conversationId = input.conversation_id;
      if (conversationId) await c.store.update("ai_conversations", conversationId, { updated_at: at });
      else {
        conversationId = crypto.randomUUID();
        await c.store.insert("ai_conversations", [{ id: conversationId, user_id: c.userId, title: clip(input.user, 80), created_at: at, updated_at: at }]);
      }
      const base = { user_id: c.userId, conversation_id: conversationId };
      await c.store.insert("ai_messages", [
        { id: crypto.randomUUID(), ...base, role: "user", content: input.user, actions: [], source: "user", created_at: at },
        { id: crypto.randomUUID(), ...base, role: "assistant", content: input.assistant, actions: input.actions, source: input.source, created_at: new Date(c.now.getTime() + 1).toISOString() },
      ]);
      return { conversation_id: conversationId };
    },
  ),

  deleteConversation: op(z.object({ id }), async (c, input) => c.store.remove("ai_conversations", [input.id])),
};

export type OpName = keyof typeof ops;
export type OpInput<K extends OpName> = z.input<(typeof ops)[K]["schema"]>;
export type OpResult<K extends OpName> = Awaited<ReturnType<(typeof ops)[K]["run"]>>;
export const isOp = (name: string): name is OpName => Object.hasOwn(ops, name);

/** Validates, runs, and reports exactly which rows changed. */
export async function execute<K extends OpName>(name: K, input: unknown, ctx: Ctx): Promise<{ data: OpResult<K>; patch: Patch }> {
  const definition = ops[name];
  const parsed = definition.schema.safeParse(input);
  if (!parsed.success) throw new AppError("invalid", parsed.error.issues[0]?.message ?? "That input isn't valid.");
  const { store, patch } = recordingStore(ctx.store);
  const data = await (definition.run as (c: Ctx, i: unknown) => Promise<unknown>)({ ...ctx, store }, parsed.data);
  return { data: data as OpResult<K>, patch };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function find(c: Ctx, table: "tasks", rowId: string): Promise<Task>;
async function find(c: Ctx, table: "goals", rowId: string): Promise<import("./types").Goal>;
async function find(c: Ctx, table: "tasks" | "goals", rowId: string) {
  const [row] = await c.store.list(table, { eq: { id: rowId }, limit: 1 });
  if (!row) throw new AppError("not_found", "That item no longer exists.");
  return row;
}

async function preferences(c: Ctx): Promise<Preferences> {
  const [row] = await c.store.list("user_preferences", { eq: { user_id: c.userId }, limit: 1 });
  if (!row) throw new AppError("not_found", "Your preferences are missing. Sign out and back in.");
  return row;
}

const touch = (c: Ctx, taskId: string) => c.store.update("tasks", taskId, { last_activity_at: c.now.toISOString() });

/** Returns true when the entry is new; the dedupe key makes every award happen once. */
async function log(c: Ctx, kind: LogKind, key: string, extra: { task_id?: string | null; xp?: number; minutes?: number; meta?: Record<string, unknown> } = {}): Promise<boolean> {
  const rows = await c.store.insert(
    "productivity_logs",
    [{ id: crypto.randomUUID(), user_id: c.userId, kind, dedupe_key: key, occurred_at: c.now.toISOString(), task_id: extra.task_id ?? null, xp: extra.xp ?? 0, minutes: extra.minutes ?? 0, meta: extra.meta ?? {} }],
    { ignoreDuplicates: ["user_id", "dedupe_key"] },
  );
  return rows.length > 0;
}

async function statsInput(c: Ctx) {
  const [tasks, focus_sessions, goals, milestones, productivity_logs] = await Promise.all([
    c.store.list("tasks"), c.store.list("focus_sessions"), c.store.list("goals"), c.store.list("milestones"), c.store.list("productivity_logs"),
  ]);
  return { tasks, focus_sessions, goals, milestones, productivity_logs };
}

/** Unlocks anything newly earned and returns the names, for the toast. */
async function award(c: Ctx): Promise<string[]> {
  const [prefs, input, have] = await Promise.all([preferences(c), statsInput(c), c.store.list("user_achievements")]);
  const stats = computeStats(input, { now: c.now, tz: prefs.timezone, workingDays: prefs.working_days });
  const fresh = newlyUnlocked(stats, new Set(have.map((a) => a.achievement_code)));
  if (!fresh.length) return [];
  const at = c.now.toISOString();
  const saved = await c.store.insert("user_achievements", fresh.map((a) => ({ id: crypto.randomUUID(), user_id: c.userId, achievement_code: a.code, unlocked_at: at })), { ignoreDuplicates: ["user_id", "achievement_code"] });
  const names: string[] = [];
  for (const row of saved) {
    const def = fresh.find((a) => a.code === row.achievement_code)!;
    names.push(def.name);
    await log(c, "achievement", `achievement:${def.code}`, { xp: def.xp });
    if (prefs.notify_achievements)
      await c.store.insert("notifications", [{ id: crypto.randomUUID(), user_id: c.userId, kind: "achievement", title: `Unlocked: ${def.name}`, body: `${def.description} +${def.xp} XP`, href: "/app/progress", dedupe_key: `achievement:${def.code}`, read_at: null, delivered_at: null, created_at: at }], { ignoreDuplicates: ["user_id", "dedupe_key"] });
  }
  return names;
}

async function complete(c: Ctx, task: Task, position?: number) {
  const at = c.now.toISOString();
  await c.store.update("tasks", task.id, { status: "completed", completed_at: at, last_activity_at: at, ...(position === undefined ? {} : { position }) });

  const xp = taskXp(task, at);
  const first = await log(c, "task_completed", `complete:${task.id}`, { task_id: task.id, xp });

  // Only the first completion spawns the next occurrence, so undo + redo doesn't duplicate it.
  if (first && task.recurrence !== "none") {
    const { timezone } = await preferences(c);
    const next = newTask(c, { ...task, id: crypto.randomUUID(), due_at: nextDue(task.due_at, task.recurrence, c.now, timezone), source: "recurrence", status: "todo", position: c.now.getTime() });
    await c.store.insert("tasks", [next]);
    const steps = await c.store.list("subtasks", { eq: { task_id: task.id } });
    await c.store.insert("subtasks", steps.map((s) => newSubtask(c, next.id, s.title, s.position)));
  }

  if (task.milestone_id) {
    const siblings = await c.store.list("tasks", { eq: { milestone_id: task.milestone_id } });
    if (siblings.every((t) => t.id === task.id || t.status === "completed" || t.status === "archived")) await c.store.update("milestones", task.milestone_id, { completed_at: at });
  }
  return { xp: first ? xp : 0, unlocked: await award(c) };
}

function assertSpan(span: { starts_at: string; ends_at: string }, maxMinutes: number) {
  const length = minutesOf(span);
  if (length <= 0) throw new AppError("invalid", "The end has to be after the start.");
  if (length > maxMinutes) throw new AppError("invalid", "That's longer than a single entry can be.");
}

function newTask(c: Ctx, input: Partial<Task> & { title: string }): Task {
  const at = c.now.toISOString();
  return {
    id: input.id ?? crypto.randomUUID(), user_id: c.userId, goal_id: input.goal_id ?? null, milestone_id: input.milestone_id ?? null, project_id: input.project_id ?? null,
    title: input.title, description: input.description ?? "", status: input.status ?? "todo", priority: input.priority ?? "medium", impact: input.impact ?? 3,
    energy: input.energy ?? "medium", estimate_minutes: input.estimate_minutes ?? 30, due_at: input.due_at ?? null, tags: input.tags ?? [], recurrence: input.recurrence ?? "none",
    position: input.position ?? c.now.getTime(), postponed_count: 0, source: input.source ?? "manual", last_activity_at: at, completed_at: null, created_at: at, updated_at: at,
  };
}

const newSubtask = (c: Ctx, task_id: string, text: string, position: number): Subtask => ({
  id: crypto.randomUUID(), user_id: c.userId, task_id, title: text, done: false, position, created_at: c.now.toISOString(), updated_at: c.now.toISOString(),
});

const newDependency = (c: Ctx, task_id: string, depends_on_id: string): TaskDependency => ({
  id: crypto.randomUUID(), user_id: c.userId, task_id, depends_on_id, created_at: c.now.toISOString(),
});
