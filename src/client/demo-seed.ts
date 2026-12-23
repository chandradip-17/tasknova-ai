import { ACHIEVEMENTS, computeStats, newlyUnlocked, taskXp } from "@/core/engine/gamification";
import { rankTasks } from "@/core/engine/priority";
import { addDays, atMinute, dayKey, minuteOfDay, weekdayOf } from "@/core/time";
import { emptySnapshot, type Energy, type Priority, type Snapshot, type Task } from "@/core/types";

/**
 * Sample workspace for demo mode: a fictional student founder, Maya, four weeks
 * into building a reading app. Dates are relative to today so the story always
 * holds. This never touches an account.
 */
export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";

export function demoSnapshot(now: Date, timezone: string): Snapshot {
  const s = emptySnapshot();
  const user_id = DEMO_USER_ID;
  const today = dayKey(now, timezone);
  const at = (offset: number, minute: number) => atMinute(addDays(today, offset), minute, timezone).toISOString();
  const uid = () => crypto.randomUUID();
  const start = at(-29, 540);
  const minuteNow = minuteOfDay(now, timezone);

  s.profiles.push({ id: user_id, display_name: "Maya", headline: "Computer science student, building Lumen", created_at: start, updated_at: start });
  s.user_preferences.push({
    user_id, primary_goal: "Launch Lumen before finals", timezone, theme: "system",
    work_start_min: 540,
    // The working day stretches so there is always time left to plan, whenever the demo is shown.
    work_end_min: Math.min(1439, Math.max(1080, minuteNow + 360)),
    working_days: [...new Set([1, 2, 3, 4, 5, weekdayOf(today)])].sort(),
    focus_minutes: 25, break_minutes: 10, current_energy: null, energy_set_at: null,
    notify_deadlines: true, notify_overdue: true, notify_daily_plan: true, notify_focus: true, notify_achievements: true, notify_push: false, notify_email: false,
    onboarded_at: start, created_at: start, updated_at: start,
  });

  const goal = (title: string, description: string, category: string, target: number) => {
    const id = uid();
    s.goals.push({ id, user_id, title, description, category, target_date: addDays(today, target), status: "active", source: "ai", completed_at: null, created_at: start, updated_at: start });
    return id;
  };
  const lumen = goal("Launch Lumen, a reading app for dyslexic students", "Get a usable first version into the hands of 25 students.", "business", 24);
  const finals = goal("Pass algorithms with distinction", "Final exam plus two graded problem sets.", "learning", 31);

  const milestone = (goal_id: string, position: number, title: string, description: string, from: number, to: number, done = false) => {
    const id = uid();
    s.milestones.push({ id, user_id, goal_id, title, description, position, start_date: addDays(today, from), target_date: addDays(today, to), completed_at: done ? at(to, 1000) : null, created_at: start, updated_at: start });
    return id;
  };
  const research = milestone(lumen, 0, "Research", "Five students interviewed, one clear problem.", -28, -15, true);
  const design = milestone(lumen, 1, "Design", "The reading flow is tested on paper and screen.", -14, -4, true);
  const build = milestone(lumen, 2, "Build", "The reading view works on a phone.", -3, 12);
  const launch = milestone(lumen, 3, "Launch", "25 students are using it.", 13, 24);
  const learn = milestone(finals, 0, "Close the gaps", "No topic still feels new.", -20, 10);
  const practise = milestone(finals, 1, "Practise under pressure", "Three timed papers done.", 11, 31);

  const project = (name: string, color: "violet" | "blue", goal_id: string) => {
    const id = uid();
    s.projects.push({ id, user_id, goal_id, name, description: "", color, archived_at: null, created_at: start, updated_at: start });
    return id;
  };
  const pLumen = project("Lumen", "violet", lumen);
  const pAlgo = project("Algorithms", "blue", finals);

  let n = 0;
  const task = (title: string, o: { goal?: "lumen" | "finals"; m?: string; p?: Priority; impact?: number; e?: Energy; min?: number; due?: string | null; tags?: string[]; created?: number; description?: string; status?: Task["status"]; postponed?: number; idle?: number; recurrence?: Task["recurrence"]; doneAt?: string }) => {
    const id = uid();
    const created = at(o.created ?? -6, 560 + n);
    const row: Task = {
      id, user_id, goal_id: o.goal === "lumen" ? lumen : o.goal === "finals" ? finals : null, milestone_id: o.m ?? null, project_id: o.goal === "lumen" ? pLumen : o.goal === "finals" ? pAlgo : null,
      title, description: o.description ?? "", status: o.doneAt ? "completed" : (o.status ?? "todo"), priority: o.p ?? "medium", impact: o.impact ?? 3, energy: o.e ?? "medium", estimate_minutes: o.min ?? 45,
      due_at: o.due ?? null, tags: o.tags ?? [], recurrence: o.recurrence ?? "none", position: ++n * 1000, postponed_count: o.postponed ?? 0, source: o.goal ? "ai" : "manual",
      last_activity_at: o.doneAt ?? at(-(o.idle ?? 1), 600), completed_at: o.doneAt ?? null, created_at: created, updated_at: created,
    };
    s.tasks.push(row);
    s.productivity_logs.push({ id: uid(), user_id, kind: "task_created", task_id: id, xp: 0, minutes: 0, meta: {}, dedupe_key: `create:${id}`, occurred_at: created });
    if (o.doneAt) s.productivity_logs.push({ id: uid(), user_id, kind: "task_completed", task_id: id, xp: taskXp(row, o.doneAt), minutes: 0, meta: {}, dedupe_key: `complete:${id}`, occurred_at: o.doneAt });
    return id;
  };
  const after = (task_id: string, depends_on_id: string) => s.task_dependencies.push({ id: uid(), user_id, task_id, depends_on_id, created_at: start });

  // ── What's open now ──────────────────────────────────────────────────────
  const sync = task("Build the text-reflow engine", { goal: "lumen", m: build, p: "critical", impact: 5, e: "high", min: 120, due: at(1, 1080), tags: ["code"], status: "in_progress", description: "Line spacing, letter spacing and column width update live without losing the reader's place." });
  const ruler = task("Add the reading ruler", { goal: "lumen", m: build, p: "high", impact: 4, e: "high", min: 90, due: at(3, 1080), tags: ["code"], description: "A soft highlight that follows the current line." });
  after(ruler, sync);
  const phone = task("Test the reader on three phones", { goal: "lumen", m: build, p: "high", impact: 4, e: "medium", min: 45, due: at(5, 1080), tags: ["testing"] });
  after(phone, ruler);
  task("Problem set 4: dynamic programming", { goal: "finals", m: learn, p: "high", impact: 4, e: "high", min: 90, due: at(2, 1020), tags: ["study"], description: "Six questions. Start with the knapsack variant." });
  const essay = task("Write the accessibility grant application", { goal: "lumen", m: launch, p: "high", impact: 5, e: "high", min: 150, due: at(4, 1020), tags: ["writing"], postponed: 3, created: -16, description: "Two pages on who Lumen helps and how the money would be used." });
  task("Reply to Professor Okafor about the pilot class", { goal: "lumen", m: launch, p: "high", impact: 4, e: "low", min: 15, due: at(0, Math.min(1430, Math.max(1080, minuteNow + 240))), tags: ["admin"] });
  task("Return library books", { p: "low", impact: 1, e: "low", min: 20, due: at(-1, 1080), tags: ["admin"], postponed: 1 });
  task("Review graph algorithms chapter", { goal: "finals", m: learn, p: "medium", impact: 3, e: "medium", min: 60, due: at(6, 1080), tags: ["study"] });
  task("Clean up component names in the design file", { goal: "lumen", p: "low", impact: 2, e: "low", min: 30, tags: ["design"], created: -21, idle: 19 });
  const invite = task("Invite 25 students to the beta", { goal: "lumen", m: launch, p: "high", impact: 5, e: "low", min: 60, due: at(15, 1080), tags: ["outreach"] });
  after(invite, phone);
  task("Sit a timed past paper", { goal: "finals", m: practise, p: "high", impact: 5, e: "high", min: 180, due: at(17, 1080), tags: ["study"] });
  task("Plan next week", { p: "medium", impact: 3, e: "low", min: 20, due: at(3, 1050), tags: ["admin"], recurrence: "weekly" });

  ["Preserve the reader's position on resize", "Handle right-to-left text", "Measure performance on a long chapter"].forEach((title, i) => s.subtasks.push({ id: uid(), user_id, task_id: sync, title, done: i === 0, position: i, created_at: start, updated_at: start }));
  s.attachments.push({ id: uid(), user_id, task_id: essay, kind: "link", name: "Web accessibility guidelines", url: "https://www.w3.org/WAI/standards-guidelines/wcag/", storage_path: null, mime_type: null, size_bytes: null, created_at: start });

  // ── Four weeks of history: a slow start, then a building rhythm ──────────
  const history: [string, number, number, "lumen" | "finals" | null, string | null, Priority, string, boolean?][] = [
    ["List twenty students to interview", -28, 640, "lumen", research, "high", "outreach"], ["Read three papers on dyslexia and typography", -27, 900, "lumen", research, "high", "study"],
    ["Interview Theo about reading on a phone", -25, 690, "lumen", research, "critical", "outreach"], ["Interview two students from the support centre", -24, 660, "lumen", research, "high", "outreach"],
    ["Problem set 1: sorting", -23, 980, "finals", learn, "high", "study", true], ["Summarise interview notes", -21, 640, "lumen", research, "high", "writing"],
    ["Write the one-page problem statement", -20, 700, "lumen", research, "critical", "writing"], ["Learn amortised analysis", -18, 960, "finals", learn, "medium", "study"],
    ["Compare five reading apps", -17, 670, "lumen", research, "medium", "study"], ["Sketch the reading flow", -14, 640, "lumen", design, "high", "design"],
    ["Problem set 2: heaps", -13, 990, "finals", learn, "high", "study", true], ["Choose three readable typefaces", -12, 680, "lumen", design, "medium", "design"],
    ["Paper prototype with two students", -11, 650, "lumen", design, "critical", "design"], ["Renew student ID", -11, 720, null, null, "low", "admin"],
    ["Design the settings panel", -10, 640, "lumen", design, "high", "design"], ["Revise hash tables", -9, 950, "finals", learn, "medium", "study"],
    ["Set up the repository and deployment", -9, 630, "lumen", design, "high", "code"], ["Clickable prototype of the reader", -6, 660, "lumen", design, "critical", "design"],
    ["Problem set 3: graphs", -6, 960, "finals", learn, "high", "study"], ["Test the prototype with Theo", -5, 650, "lumen", design, "high", "design"],
    ["Fix the three biggest prototype problems", -4, 690, "lumen", design, "high", "design"], ["Import a book chapter as test data", -3, 640, "lumen", build, "medium", "code"],
    ["Build the page layout", -2, 660, "lumen", build, "high", "code"], ["Font and theme switcher", -2, 1000, "lumen", build, "medium", "code"],
    ["Flashcards for graph terms", -1, 650, "finals", learn, "medium", "study"], ["Save reader settings on the device", -1, 700, "lumen", build, "high", "code"],
  ];
  const done = history.map(([title, day, minute, g, m, p, tag, late]) =>
    ({ day, minute, id: task(title, { goal: g ?? undefined, m: m ?? undefined, p, impact: p === "critical" ? 5 : p === "high" ? 4 : 3, min: p === "low" ? 20 : 60, tags: [tag], created: Math.max(-29, day - 3), due: at(day + (late ? -1 : 1), 1080), doneAt: at(day, minute) }) }));

  const session = (task_id: string | null, day: number, minute: number, minutes: number) => {
    const id = uid();
    const ended_at = at(day, minute + minutes);
    s.focus_sessions.push({ id, user_id, task_id, planned_minutes: minutes, actual_seconds: minutes * 60, status: "completed", started_at: at(day, minute), ended_at, created_at: ended_at });
    s.productivity_logs.push({ id: uid(), user_id, kind: "focus_completed", task_id, xp: Math.floor(minutes / 5), minutes, meta: {}, dedupe_key: `focus:${id}`, occurred_at: ended_at });
  };
  done.forEach((d, i) => {
    if (i % 4 === 3) return;
    session(d.id, d.day, d.minute - 58, 25);
    if (i > 8) session(d.id, d.day, d.minute - 29, 25);
  });
  session(sync, -1, 780, 25);

  for (const offset of [-9, -6, -2, -1]) s.productivity_logs.push({ id: uid(), user_id, kind: "day_planned", task_id: null, xp: 5, minutes: 0, meta: {}, dedupe_key: `plan:${addDays(today, offset)}`, occurred_at: at(offset, 530) });
  const unlocked: [string, number][] = [["first_task", -28], ["focus_master", -20], ["milestone_done", -15], ["on_time_10", -12], ["planner", -2]];
  // Streaks depend on where the weekends fall, so anything else already earned is worked out rather than listed.
  const stats = computeStats(s, { now, tz: timezone, workingDays: s.user_preferences[0]!.working_days });
  for (const a of newlyUnlocked(stats, new Set(unlocked.map(([code]) => code)))) unlocked.push([a.code, -1]);
  for (const [code, offset] of unlocked) {
    const def = ACHIEVEMENTS.find((a) => a.code === code)!;
    s.user_achievements.push({ id: uid(), user_id, achievement_code: code, unlocked_at: at(offset, 1000) });
    s.productivity_logs.push({ id: uid(), user_id, kind: "achievement", task_id: null, xp: def.xp, minutes: 0, meta: {}, dedupe_key: `achievement:${code}`, occurred_at: at(offset, 1000) });
  }

  const event = (title: string, day: number, from: number, to: number) => s.calendar_events.push({ id: uid(), user_id, title, starts_at: at(day, from), ends_at: at(day, to), source: "manual", external_id: null, created_at: start });
  event("Algorithms lecture", 0, 660, 720);
  const meeting = Math.max(840, Math.ceil((minuteNow + 100) / 30) * 30);
  if (meeting < 1380) event("Call with the student support centre", 0, meeting, meeting + 30);
  event("Study group", 1, 960, 1050);
  event("Algorithms lecture", 2, 660, 720);
  event("Design critique", 3, 840, 900);
  // The board starts in priority order; from there the person drags cards where they like.
  const best = rankTasks({ now, tz: timezone, tasks: s.tasks, dependencies: s.task_dependencies }).map((r) => r.task.id);
  s.tasks = s.tasks.map((t) => (best.includes(t.id) ? { ...t, position: best.indexOf(t.id) * 1000 } : t));
  return s;
}
