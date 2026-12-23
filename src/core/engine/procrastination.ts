import { DAY } from "../time";
import type { Task } from "../types";
import { isOpen, isOverdue } from "./priority";

/**
 * Friction detector. Looks only at recorded behaviour of *tasks* (postponed,
 * untouched, repeatedly late) and offers a next step. It never characterises the person.
 */
export type NudgeKind = "postponed" | "untouched" | "late_pattern";
export type NudgeAction = "split" | "focus" | "reschedule" | "archive";

export interface Nudge {
  id: string;
  kind: NudgeKind;
  task_id: string | null;
  title: string;
  message: string;
  actions: NudgeAction[];
  weight: number;
}

const UNTOUCHED_DAYS = 10;

export function detectNudges(tasks: Task[], now: Date): Nudge[] {
  const out: Nudge[] = [];
  for (const t of tasks) {
    if (!isOpen(t)) continue;
    if (t.postponed_count >= 2) {
      const times = t.postponed_count === 2 ? "twice" : t.postponed_count === 3 ? "three times" : `${t.postponed_count} times`;
      const big = t.estimate_minutes > 45;
      out.push({
        id: `postponed:${t.id}`, kind: "postponed", task_id: t.id, title: t.title, weight: 10 + t.postponed_count,
        message: big
          ? `You've postponed this ${times}. Would you like to split it into smaller steps?`
          : `You've postponed this ${times}. It's short, so ten focused minutes might be enough to get it moving.`,
        actions: big ? ["split", "focus", "archive"] : ["focus", "split", "archive"],
      });
      continue;
    }
    const idle = Math.floor((now.getTime() - Date.parse(t.last_activity_at)) / DAY);
    if (idle >= UNTOUCHED_DAYS && t.status !== "in_progress") {
      out.push({
        id: `untouched:${t.id}`, kind: "untouched", task_id: t.id, title: t.title, weight: Math.min(9, idle / 5),
        message: `This hasn't moved in ${idle} days. Is it still worth doing? Taking it off the list is a fine answer.`,
        actions: ["reschedule", "focus", "archive"],
      });
    }
  }

  const since = now.getTime() - 30 * DAY;
  const missed = new Map<string, number>();
  for (const t of tasks) {
    if (!t.due_at || Date.parse(t.due_at) < since) continue;
    const late = t.completed_at ? Date.parse(t.completed_at) > Date.parse(t.due_at) : isOverdue(t, now);
    if (late) for (const tag of t.tags) missed.set(tag, (missed.get(tag) ?? 0) + 1);
  }
  const worst = [...missed].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  if (worst && worst[1] >= 3) {
    out.push({
      id: `late:${worst[0]}`, kind: "late_pattern", task_id: null, title: `#${worst[0]} deadlines`, weight: 8,
      message: `${worst[1]} tasks tagged #${worst[0]} ran past their deadline in the last 30 days. Longer estimates or later dates may fit this kind of work better.`,
      actions: [],
    });
  }
  return out.sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
}

/** Smaller first steps for a task, used when no model is available. */
export function splitTask(task: Pick<Task, "title" | "estimate_minutes">): string[] {
  const t = task.title.toLowerCase();
  if (/\b(write|draft|essay|report|paper|article|blog|proposal|email|letter)\b/.test(t))
    return ["Jot down the three points it must make", "Write a rough first section without editing", "Fill in the remaining sections", "Edit once for clarity and send or save it"];
  if (/\b(build|code|implement|develop|fix|debug|refactor|api|app|deploy|integrate)\b/.test(t))
    return ["Write one sentence describing what “done” looks like", "Get the smallest version working end to end", "Handle errors and edge cases", "Test it and clean up"];
  if (/\b(study|learn|revise|read|review|course|chapter|exam|practice)\b/.test(t))
    return ["Skim the material and list what's unfamiliar", "Work through the hardest unfamiliar part", "Do practice questions without notes", "Write a one-page summary from memory"];
  if (/\b(design|mockup|prototype|slides|presentation|deck|logo|video)\b/.test(t))
    return ["Collect two or three references", "Sketch the structure on paper", "Build the first full pass", "Get one reaction and refine"];
  if (/\b(call|meet|interview|contact|schedule|book|apply)\b/.test(t))
    return ["Find the contact details or form", "Write down what you need from it", "Do it", "Note the outcome and next step"];
  return ["Decide what “done” looks like in one sentence", "Do the first ten-minute piece", "Finish the main part", "Check it over and wrap up"];
}
