"use client";

import clsx from "clsx";
import { Check, ChevronsUp, ChevronDown, ChevronUp, Circle, CircleDashed, CircleDot, Archive, CircleCheck, Equal, ListChecks, Lock, Play, Repeat, Timer, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { completeTask, run, useData, usePrefs } from "@/client/workspace";
import { openTask } from "@/client/ui-state";
import type { Scored } from "@/core/engine/priority";
import { dayKey, daysBetween, formatClock, formatDay, formatMinutes } from "@/core/time";
import type { Priority, Status, Task } from "@/core/types";
import { Badge, IconButton } from "../ui/primitives";

export const PRIORITY_META: Record<Priority, { label: string; icon: LucideIcon; tone: "danger" | "warn" | "neutral"; color: string }> = {
  critical: { label: "Critical", icon: ChevronsUp, tone: "danger", color: "text-danger" },
  high: { label: "High", icon: ChevronUp, tone: "warn", color: "text-warn" },
  medium: { label: "Medium", icon: Equal, tone: "neutral", color: "text-ink-2" },
  low: { label: "Low", icon: ChevronDown, tone: "neutral", color: "text-ink-3" },
};

export const STATUS_META: Record<Status, { label: string; icon: LucideIcon; color: string }> = {
  backlog: { label: "Backlog", icon: CircleDashed, color: "text-ink-3" },
  todo: { label: "To do", icon: Circle, color: "text-ink-2" },
  in_progress: { label: "In progress", icon: CircleDot, color: "text-blue-ink" },
  completed: { label: "Completed", icon: CircleCheck, color: "text-good" },
  archived: { label: "Archived", icon: Archive, color: "text-ink-3" },
};

export function PriorityMark({ priority, showLabel }: { priority: Priority; showLabel?: boolean }) {
  const { icon: Icon, label, color } = PRIORITY_META[priority];
  return (
    <span className={clsx("inline-flex items-center gap-1 text-[0.8125rem]", color)} title={`${label} priority`}>
      <Icon className="size-4" aria-hidden />
      <span className={showLabel ? "" : "sr-only"}>{label}{showLabel ? "" : " priority"}</span>
    </span>
  );
}

export function DueLabel({ task, now }: { task: Task; now: Date }) {
  const { timezone } = usePrefs();
  if (!task.due_at) return null;
  const diff = daysBetween(dayKey(now, timezone), dayKey(task.due_at, timezone));
  const late = !task.completed_at && Date.parse(task.due_at) < now.getTime();
  const day = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : formatDay(dayKey(task.due_at, timezone), diff > 1 && diff < 7 ? { weekday: "short" } : { month: "short", day: "numeric" });
  return (
    <span className={clsx("num text-[0.8125rem]", late ? "font-medium text-danger" : diff <= 1 && !task.completed_at ? "text-warn" : "text-ink-3")}>
      {late && <span className="sr-only">Overdue, was due </span>}
      {day}{diff === 0 && !task.completed_at ? ` ${formatClock(task.due_at, timezone)}` : ""}
    </span>
  );
}

export function CompleteToggle({ task }: { task: Task }) {
  const done = task.status === "completed";
  return (
    <button
      type="button" role="checkbox" aria-checked={done} aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
      onClick={(e) => {
        e.stopPropagation();
        if (done) void run("moveTask", { id: task.id, status: "todo" }, { optimistic: { tasks: [{ ...task, status: "todo", completed_at: null }] } });
        else void completeTask(task.id);
      }}
      className="group/check -m-2 grid size-9 shrink-0 place-items-center"
    >
      <span className={clsx("grid size-5 place-items-center rounded-full border-[1.5px] transition-colors", done ? "border-good bg-good text-bg" : "border-line-strong group-hover/check:border-good group-hover/check:text-good")}>
        <Check className={clsx("size-3 transition-opacity", done ? "opacity-100" : "opacity-0 group-hover/check:opacity-100")} strokeWidth={3} aria-hidden />
      </span>
    </button>
  );
}

export function useStartFocus() {
  const router = useRouter();
  return (id: string) => router.push(`/app/focus?task=${id}`);
}

export function TaskRow({ task, now, scored, showReason, showScore = true }: { task: Task; now: Date; scored?: Scored; showReason?: boolean; showScore?: boolean }) {
  const startFocus = useStartFocus();
  const allSubtasks = useData((d) => d.subtasks);
  const subtasks = useMemo(() => allSubtasks.filter((s) => s.task_id === task.id), [allSubtasks, task.id]);
  const done = task.status === "completed";
  return (
    <div className="group relative flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-hover">
      <span className="relative z-10 pt-0.5"><CompleteToggle task={task} /></span>
      <div className="min-w-0 flex-1">
        {/* The title button's ::after covers the row, so the whole row opens the task with one tab stop. */}
        <button type="button" onClick={() => openTask(task.id)} className={clsx("block w-full text-left font-medium leading-snug wrap-anywhere after:absolute after:inset-0 after:rounded-xl", done && "text-ink-3 line-through decoration-line-strong")}>
          {task.title}
        </button>
        {showReason && scored && <p className="mt-0.5 text-sm text-ink-2">{scored.reason}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-ink-3">
          <PriorityMark priority={task.priority} />
          <DueLabel task={task} now={now} />
          <span className="num">{formatMinutes(task.estimate_minutes)}</span>
          {subtasks.length > 0 && <span className="num inline-flex items-center gap-1"><ListChecks className="size-3.5" aria-hidden />{subtasks.filter((s) => s.done).length}/{subtasks.length}<span className="sr-only"> subtasks done</span></span>}
          {task.recurrence !== "none" && <span className="inline-flex items-center gap-1"><Repeat className="size-3.5" aria-hidden />{task.recurrence}</span>}
          {scored && scored.blockedBy.length > 0 && <span className="inline-flex items-center gap-1"><Lock className="size-3.5" aria-hidden />Waiting</span>}
          {task.tags.slice(0, 2).map((t) => <span key={t}>#{t}</span>)}
        </div>
      </div>
      {!done && (
        <div className="relative z-10 flex items-center gap-1">
          <IconButton label={`Focus on ${task.title}`} icon={Play} onClick={() => startFocus(task.id)} className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 max-md:hidden" />
          {showScore && scored && <ScoreDial scored={scored} />}
        </div>
      )}
    </div>
  );
}

/** The number, always next to an explanation of where it came from. */
export function ScoreDial({ scored }: { scored: Scored }) {
  const r = 13;
  const c = 2 * Math.PI * r;
  return (
    <button type="button" onClick={() => openTask(scored.task.id)} aria-label={`Priority score ${scored.score} of 100. ${scored.reason} Open to see why.`} title={scored.reason} className="relative grid size-9 place-items-center rounded-full">
      <svg viewBox="0 0 32 32" className="absolute inset-0 size-9 -rotate-90" aria-hidden>
        <circle cx="16" cy="16" r={r} fill="none" stroke="var(--violet-soft)" strokeWidth="2.5" />
        <circle cx="16" cy="16" r={r} fill="none" stroke="var(--violet)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${(scored.score / 100) * c} ${c}`} />
      </svg>
      <span className="num text-xs font-semibold">{scored.score}</span>
    </button>
  );
}

/** Every point in the score, laid out as one bar per factor. */
export function ScoreBreakdown({ scored }: { scored: Scored }) {
  return (
    <div className="rounded-xl bg-sunken p-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">Why this score</h3>
        <span className="num text-sm font-semibold text-violet-ink">{scored.score}<span className="font-normal text-ink-3"> / 100</span></span>
      </div>
      <p className="mb-3 text-sm text-ink-2">{scored.reason}</p>
      <dl className="grid gap-2">
        {scored.factors.map((f) => (
          <div key={f.key} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3 text-[0.8125rem]" title={f.detail}>
            <dt className="text-ink-2">{f.label}</dt>
            <dd className="h-1.5 overflow-hidden rounded-full bg-violet-soft"><div className="h-full rounded-full bg-violet" style={{ width: `${(f.points / f.max) * 100}%` }} /><span className="sr-only">{f.detail}</span></dd>
            <dd className="num text-right text-ink-3">+{f.points}</dd>
          </div>
        ))}
      </dl>
      {scored.blockedBy.length > 0 && <p className="mt-3 text-[0.8125rem] text-ink-3">Reduced to about a third, because it can&apos;t start until its prerequisite is finished.</p>}
    </div>
  );
}

export const FocusBadge = ({ minutes }: { minutes: number }) => <Badge tone="blue" icon={Timer}>{formatMinutes(minutes)}</Badge>;
