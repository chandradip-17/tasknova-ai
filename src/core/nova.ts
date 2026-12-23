import { z } from "zod";
import { goalProgress, analyse } from "./engine/analytics";
import { findConflicts, planDay } from "./engine/planner";
import { activeEnergy, isOverdue, rankTasks } from "./engine/priority";
import { detectNudges, splitTask } from "./engine/procrastination";
import { analyseRescue } from "./engine/rescue";
import { addDays, atMinute, dayKey, formatClock, formatDay, formatMinutes, relativeDay } from "./time";
import { PRIORITIES, type Snapshot, type Task } from "./types";

/**
 * The only things NOVA can ask for. Each one is shown as a card and runs through
 * the normal, validated operations after the user presses it. The model has no
 * other route to the database.
 */
export const NovaActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("create_task"), title: z.string().trim().min(1).max(200), priority: z.enum(PRIORITIES), estimate_minutes: z.number().int().min(5).max(480), due_at: z.iso.datetime({ offset: true }).nullable() }),
  z.object({ type: z.literal("reschedule_task"), task_id: z.uuid(), due_at: z.iso.datetime({ offset: true }) }),
  z.object({ type: z.literal("set_priority"), task_id: z.uuid(), priority: z.enum(PRIORITIES) }),
  z.object({ type: z.literal("add_subtasks"), task_id: z.uuid(), titles: z.array(z.string().trim().min(1).max(200)).min(1).max(8) }),
  z.object({ type: z.literal("plan_day"), minutes: z.number().int().min(15).max(960).nullable() }),
  z.object({ type: z.literal("start_focus"), task_id: z.uuid() }),
  z.object({ type: z.literal("open"), href: z.enum(["/app/planner", "/app/tasks", "/app/goals/new", "/app/analytics", "/app/review", "/app/focus"]) }),
]);
export type NovaAction = z.infer<typeof NovaActionSchema>;

export interface NovaReply { reply: string; actions: NovaAction[] }

export type NovaContext = Pick<Snapshot, "tasks" | "goals" | "task_dependencies" | "calendar_events" | "schedule_blocks" | "focus_sessions" | "user_preferences" | "subtasks">;

/** Flat, nullable shape: simplest for a model to fill reliably. Converted by toActions. */
export const ModelReplySchema = z.object({
  reply: z.string().describe("Short markdown answer. Never claims a change was made."),
  actions: z.array(z.object({
    type: z.enum(["create_task", "reschedule_task", "set_priority", "add_subtasks", "plan_day", "start_focus", "open"]),
    task_id: z.string().nullable().describe("An id copied from the task list, for actions about an existing task"),
    title: z.string().nullable().describe("create_task only"),
    priority: z.enum(PRIORITIES).nullable(),
    minutes: z.number().int().nullable().describe("Estimate for create_task, or available time for plan_day"),
    due_at: z.string().nullable().describe("ISO 8601 date-time with offset"),
    titles: z.array(z.string()).nullable().describe("add_subtasks only"),
    href: z.string().nullable().describe("open only"),
  })).describe("At most three suggested actions for the user to confirm"),
});

/** Drops anything malformed or pointing at a task the user doesn't have. */
export function toActions(raw: z.infer<typeof ModelReplySchema>["actions"], tasks: Task[]): NovaAction[] {
  const ids = new Set(tasks.map((t) => t.id));
  return raw.slice(0, 3).flatMap((a) => {
    const parsed = NovaActionSchema.safeParse({ ...a, estimate_minutes: a.minutes ?? 30, priority: a.priority ?? (a.type === "create_task" ? "medium" : null) });
    if (!parsed.success) return [];
    return "task_id" in parsed.data && !ids.has(parsed.data.task_id) ? [] : [parsed.data];
  });
}

/** Compact, plain-text view of the workspace for the model. Bounded so cost and latency stay predictable. */
export function describeContext(c: NovaContext, now: Date): string {
  const prefs = c.user_preferences[0]!;
  const tz = prefs.timezone;
  const today = dayKey(now, tz);
  const ranked = rankTasks({ now, tz, tasks: c.tasks, dependencies: c.task_dependencies, energy: activeEnergy(prefs, now) });
  const a = analyse({ ...c, now, tz, workingDays: prefs.working_days });
  return JSON.stringify({
    now: `${today} ${formatClock(now, tz)} (${tz})`,
    working_hours: `${prefs.work_start_min / 60}h-${prefs.work_end_min / 60}h, weekdays ${prefs.working_days.join(",")} (0=Sun)`,
    energy: activeEnergy(prefs, now) ?? "not set",
    open_task_count: ranked.length,
    tasks: ranked.slice(0, 40).map((s) => ({
      id: s.task.id, title: s.task.title, status: s.task.status, priority: s.task.priority, impact: s.task.impact, energy: s.task.energy,
      minutes: s.task.estimate_minutes, due: s.task.due_at, overdue: s.overdue, postponed: s.task.postponed_count, score: s.score, why: s.reason,
    })),
    goals: c.goals.filter((g) => g.status === "active").slice(0, 10).map((g) => ({ title: g.title, target: g.target_date, ...goalProgress(g.id, c.tasks) })),
    today_schedule: c.schedule_blocks.filter((b) => dayKey(b.starts_at, tz) === today).map((b) => `${formatClock(b.starts_at, tz)}-${formatClock(b.ends_at, tz)} ${b.title}`),
    events_next_7_days: c.calendar_events.filter((e) => dayKey(e.ends_at, tz) >= today && dayKey(e.starts_at, tz) <= addDays(today, 7)).slice(0, 30).map((e) => `${dayKey(e.starts_at, tz)} ${formatClock(e.starts_at, tz)}-${formatClock(e.ends_at, tz)} ${e.title}`),
    stats: { completed_this_week: a.thisWeek.completed, completed_by_this_point_last_week: a.lastWeek.completed, focus_minutes_this_week: a.thisWeek.focusMinutes, overdue: a.overdue, streak_days: a.streak.current },
  });
}

// ── Offline NOVA ────────────────────────────────────────────────────────────

const NUMBER_WORDS: Record<string, number> = { one: 1, an: 1, a: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };

export function parseMinutes(text: string): number | null {
  const h = /\b(\d+(?:\.\d+)?|one|an|a|two|three|four|five|six|seven|eight)\s*(?:-\s*)?(?:hours?|hrs?|h)\b/i.exec(text);
  const m = /\b(\d{1,3})\s*(?:minutes?|mins?|m)\b/i.exec(text);
  if (!h && !m) return null;
  const hours = h ? (NUMBER_WORDS[h[1]!.toLowerCase()] ?? Number(h[1])) : 0;
  const total = Math.round(hours * 60 + (m ? Number(m[1]) : 0));
  return total >= 15 ? Math.min(total, 960) : null;
}

/** Finds the task a message refers to by word overlap; null when it isn't clear. */
export function mentionedTask(text: string, tasks: Task[]): Task | null {
  const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
  const asked = words(text);
  let best: { task: Task; score: number } | null = null;
  for (const task of tasks) {
    const title = words(task.title);
    if (!title.size) continue;
    const hits = [...title].filter((w) => asked.has(w)).length;
    const score = hits / title.size;
    if (hits && score >= 0.4 && (!best || score > best.score)) best = { task, score };
  }
  return best?.task ?? null;
}

/**
 * Answers the questions NOVA is asked most, straight from the engines. Runs when no
 * model is configured or it fails, so the assistant is never a dead end.
 */
export function engineReply(message: string, c: NovaContext, now: Date): NovaReply {
  const prefs = c.user_preferences[0]!;
  const tz = prefs.timezone;
  const today = dayKey(now, tz);
  const q = message.toLowerCase();
  const energy = activeEnergy(prefs, now);
  const ranked = rankTasks({ now, tz, tasks: c.tasks, dependencies: c.task_dependencies, energy });
  const ready = ranked.filter((s) => !s.blockedBy.length);
  const overdue = c.tasks.filter((t) => isOverdue(t, now));
  const list = (xs: string[]) => xs.map((x, i) => `${i + 1}. ${x}`).join("\n");

  if (!ranked.length)
    return { reply: "Your list is empty, so there's nothing to rank yet. Tell me about a goal and I'll turn it into a plan you can edit.", actions: [{ type: "open", href: "/app/goals/new" }] };

  const target = mentionedTask(message, ranked.map((s) => s.task));

  if (/\b(break|split|smaller|steps|subtask)/.test(q)) {
    const task = target ?? detectNudges(c.tasks, now).map((n) => c.tasks.find((t) => t.id === n.task_id)).find(Boolean) ?? [...ready].sort((a, b) => b.task.estimate_minutes - a.task.estimate_minutes)[0]?.task;
    if (task) {
      const steps = splitTask(task);
      return { reply: `Here's a way to split **${task.title}**:\n\n${list(steps)}\n\nDo only the first step today. Add them as subtasks if they fit.`, actions: [{ type: "add_subtasks", task_id: task.id, titles: steps }, { type: "start_focus", task_id: task.id }] };
    }
  }

  if (/\b(conflict|clash|overlap|double.?book)/.test(q)) {
    const items = [...c.calendar_events, ...c.schedule_blocks.filter((b) => b.kind === "task")].filter((x) => dayKey(x.ends_at, tz) >= today);
    const conflicts = findConflicts(items);
    const rescue = analyseRescue({ now, prefs, tasks: c.tasks, dependencies: c.task_dependencies, events: c.calendar_events });
    if (!conflicts.length && !rescue.atRisk.length) return { reply: "No conflicts. Nothing overlaps on your calendar, and the work due in the next two weeks fits your free time.", actions: [] };
    const lines = [
      ...conflicts.slice(0, 3).map((x) => `**${x.a.title}** overlaps **${x.b.title}** ${relativeDay(x.starts_at, now, tz)} at ${formatClock(x.starts_at, tz)}`),
      ...rescue.atRisk.slice(0, 3).map((r) => `**${r.title}** is short by about ${formatMinutes(r.shortBy)} before its deadline`),
    ];
    return { reply: `I found ${lines.length === 1 ? "one thing" : `${lines.length} things`} to look at:\n\n${list(lines)}`, actions: [{ type: "open", href: "/app/planner" }] };
  }

  if (/\b(procrastinat|stuck|avoid|motivat|can'?t start|putting off|overwhelm|distract)/.test(q)) {
    const nudge = detectNudges(c.tasks, now).find((n) => n.task_id);
    const task = target ?? c.tasks.find((t) => t.id === nudge?.task_id) ?? ready[0]?.task;
    if (task) {
      const first = splitTask(task)[0]!;
      const count = task.postponed_count >= 2 ? ` It's been moved ${task.postponed_count} times, which usually means the first step isn't clear.` : "";
      return { reply: `Let's make starting easy. Take **${task.title}**.${count}\n\nFor the next ten minutes, just do this: *${first.charAt(0).toLowerCase() + first.slice(1)}*. Stopping after that is allowed.`, actions: [{ type: "start_focus", task_id: task.id }, { type: "add_subtasks", task_id: task.id, titles: splitTask(task) }] };
    }
  }

  const minutes = parseMinutes(q);
  if (minutes || /\b(plan|schedule|organi[sz]e)\b.*\b(day|today|morning|afternoon)|\bmy day\b|\btime ?block/.test(q)) {
    const plan = planDay({ day: today, now, prefs, tasks: c.tasks, dependencies: c.task_dependencies, events: c.calendar_events, energy, minutesAvailable: minutes ?? undefined });
    const blocks = plan.blocks.filter((b) => b.kind === "task");
    if (!blocks.length) return { reply: "Your working hours for today are over or fully booked, so I can't fit anything in without going past them. Want to look at tomorrow?", actions: [{ type: "open", href: "/app/planner" }] };
    const lines = blocks.map((b) => `**${formatClock(b.starts_at, tz)}–${formatClock(b.ends_at, tz)}** ${b.title}`);
    const rest = plan.leftOut.length ? ` ${plan.leftOut.length} ${plan.leftOut.length === 1 ? "task waits" : "tasks wait"} for another day.` : "";
    return { reply: `${minutes ? `With ${formatMinutes(minutes)}, start with what matters most:` : "Here's a realistic day:"}\n\n${lines.map((l) => `- ${l}`).join("\n")}\n\nThat's ${formatMinutes(plan.scheduledMinutes)} of work${plan.breakMinutes ? ` and ${formatMinutes(plan.breakMinutes)} of breaks` : ""}.${rest}`, actions: [{ type: "plan_day", minutes }] };
  }

  if (/\b(overdue|late|missed|behind)\b/.test(q)) {
    if (!overdue.length) return { reply: "Nothing is overdue. You're up to date.", actions: [] };
    return { reply: `${overdue.length} ${overdue.length === 1 ? "task is" : "tasks are"} past due:\n\n${list(overdue.slice(0, 5).map((t) => `**${t.title}**, due ${relativeDay(t.due_at!, now, tz)}`))}\n\nTask Rescue can propose dates that fit your week.`, actions: [{ type: "open", href: "/app/planner" }] };
  }

  if (/\b(review|progress|productiv|how am i|how did i|this week|stats|doing)\b/.test(q)) {
    const a = analyse({ ...c, now, tz, workingDays: prefs.working_days });
    const lead = a.insights[0]?.text ?? "There isn't enough history for trends yet.";
    return { reply: `This week: **${a.thisWeek.completed}** tasks done, **${formatMinutes(a.thisWeek.focusMinutes)}** focused, **${a.overdue}** overdue.\n\n${lead}`, actions: [{ type: "open", href: "/app/review" }] };
  }

  if (/\b(deadline|realistic|when (should|can)|due date|how long)\b/.test(q)) {
    const task = target ?? ready.find((s) => !s.task.due_at)?.task ?? ready[0]?.task;
    if (task) {
      for (let i = 0; i < 21; i++) {
        const day = addDays(today, i);
        if (!prefs.working_days.includes(new Date(`${day}T00:00:00Z`).getUTCDay())) continue;
        const plan = planDay({ day, now, prefs, tasks: c.tasks, dependencies: c.task_dependencies, events: c.calendar_events, only: [task.id] });
        const last = plan.blocks.at(-1);
        // One day of slack, because the first free gap is never a safe promise.
        if (last) {
          let safe = addDays(day, 1);
          while (!prefs.working_days.includes(new Date(`${safe}T00:00:00Z`).getUTCDay())) safe = addDays(safe, 1);
          return { reply: `**${task.title}** needs about ${formatMinutes(task.estimate_minutes)}. The first gap that fits is ${relativeDay(last.starts_at, now, tz)}, so a realistic deadline is **${formatDay(safe)}**, which leaves a day of slack.`, actions: [{ type: "reschedule_task", task_id: task.id, due_at: atMinute(safe, Math.min(prefs.work_end_min, 1439), tz).toISOString() }] };
        }
      }
    }
  }

  if (/\b(why|priorit|important|explain)\b/.test(q)) {
    const top = target ? ranked.filter((s) => s.task.id === target.id) : ready.slice(0, 3);
    return { reply: top.map((s) => `**${s.task.title}** scores ${s.score}/100.\n${s.factors.filter((f) => f.points > 0).sort((x, y) => y.points - x.points).slice(0, 4).map((f) => `- ${f.label}: +${f.points} (${f.detail.toLowerCase()})`).join("\n")}`).join("\n\n"), actions: top[0] ? [{ type: "start_focus", task_id: top[0].task.id }] : [] };
  }

  const top = ready[0] ?? ranked[0]!;
  const then = ready.slice(1, 3).map((s) => `**${s.task.title}**`).join(" and ");
  return {
    reply: `Work on **${top.task.title}** next. ${top.reason} It should take about ${formatMinutes(top.task.estimate_minutes)}.${then ? `\n\nAfter that: ${then}.` : ""}`,
    actions: [{ type: "start_focus", task_id: top.task.id }, { type: "plan_day", minutes: null }],
  };
}
