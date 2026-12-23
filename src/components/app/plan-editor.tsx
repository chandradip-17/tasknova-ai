"use client";

import { ChevronDown, Lock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { PlanDraft, PlanTask } from "@/core/plan";
import { addDays, formatDay, formatMinutes } from "@/core/time";
import { ENERGIES, PRIORITIES } from "@/core/types";
import { Button, Field, IconButton } from "../ui/primitives";
import { PRIORITY_META, PriorityMark } from "./task-bits";

/** Review surface for a proposed plan: every task can be changed or removed before anything is saved. */
export function PlanEditor({ plan, today, onChange }: { plan: PlanDraft; today: string; onChange: (next: PlanDraft) => void }) {
  const byKey = new Map(plan.phases.flatMap((p) => p.tasks.map((t) => [t.key, t])));
  const edit = (phase: number, change: (tasks: PlanTask[]) => PlanTask[]) => onChange({ ...plan, phases: plan.phases.map((p, i) => (i === phase ? { ...p, tasks: change(p.tasks) } : p)) });

  return (
    <div className="grid gap-4">
      {/* The whole roadmap at a glance: phases to scale along the timeline. */}
      <div className="card overflow-hidden p-4" aria-hidden>
        <div className="grid gap-1.5">
          {plan.phases.map((p, i) => (
            <div key={i} className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 text-[0.8125rem] sm:grid-cols-[9rem_minmax(0,1fr)]">
              <span className="truncate text-ink-2">{p.title}</span>
              <span className="relative h-3 rounded-full bg-sunken"><span className="absolute inset-y-0 rounded-full bg-violet" style={{ left: `${((p.start_day - 1) / plan.total_days) * 100}%`, width: `max(8px, ${((p.end_day - p.start_day + 1) / plan.total_days) * 100}%)` }} /></span>
            </div>
          ))}
        </div>
      </div>
      {plan.phases.map((p, i) => (
        <section key={i} className="card p-4 sm:p-5">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="font-semibold">{p.title}</h3>
            <p className="num text-sm text-ink-3">{formatDay(addDays(today, p.start_day - 1), { month: "short", day: "numeric" })} to {formatDay(addDays(today, p.end_day - 1), { month: "short", day: "numeric" })}</p>
          </div>
          <p className="mb-3 text-sm text-ink-2">{p.description}</p>
          <ul className="grid gap-1">
            {p.tasks.map((t) => (
              <PlanRow key={t.key} task={t} today={today} days={plan.total_days} waitsFor={t.depends_on.map((k) => byKey.get(k)?.title).filter((x): x is string => !!x)}
                onChange={(next) => edit(i, (ts) => ts.map((x) => (x.key === t.key ? next : x)))} onRemove={() => edit(i, (ts) => ts.filter((x) => x.key !== t.key))} />
            ))}
            {p.tasks.length === 0 && <li className="px-2 py-3 text-sm text-ink-3">No tasks left. This phase won&apos;t be saved.</li>}
          </ul>
          <Button size="sm" variant="ghost" icon={Plus} className="mt-1" onClick={() => edit(i, (ts) => [...ts, { key: `n${crypto.randomUUID().slice(0, 8)}`, title: "New task", description: "", estimate_minutes: 60, priority: "medium", impact: 3, energy: "medium", due_day: p.end_day, depends_on: [] }])}>Add a task</Button>
        </section>
      ))}
    </div>
  );
}

function PlanRow({ task, today, days, waitsFor, onChange, onRemove }: { task: PlanTask; today: string; days: number; waitsFor: string[]; onChange: (t: PlanTask) => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const set = <K extends keyof PlanTask>(k: K, v: PlanTask[K]) => onChange({ ...task, [k]: v });
  return (
    <li className="rounded-xl border border-transparent transition-colors data-[open=true]:border-line data-[open=true]:bg-sunken" data-open={open}>
      <div className="flex items-center gap-1 rounded-xl hover:bg-hover">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-start gap-3 rounded-xl px-2 py-2.5 text-left">
          <ChevronDown className={`mt-0.5 size-4 shrink-0 text-ink-3 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-medium leading-snug">{task.title}</span>
            <span className="num mt-0.5 flex flex-wrap items-center gap-x-3 text-[0.8125rem] text-ink-3"><PriorityMark priority={task.priority} showLabel /><span>{formatMinutes(task.estimate_minutes)}</span><span>by {formatDay(addDays(today, task.due_day - 1), { month: "short", day: "numeric" })}</span></span>
          </span>
        </button>
        <IconButton label={`Remove ${task.title}`} icon={Trash2} onClick={onRemove} />
      </div>
      {open && (
        <div className="grid gap-3 px-3 pb-4 pt-1 sm:grid-cols-4">
          <Field label="Title" className="sm:col-span-4">{(p) => <input {...p} className="field" value={task.title} maxLength={200} onChange={(e) => set("title", e.target.value)} />}</Field>
          <Field label="Done when" className="sm:col-span-4">{(p) => <textarea {...p} rows={2} className="field" value={task.description} maxLength={1000} onChange={(e) => set("description", e.target.value)} />}</Field>
          <Field label="Minutes">{(p) => <input {...p} type="number" min={15} max={480} step={5} className="field num" value={task.estimate_minutes || ""} onChange={(e) => set("estimate_minutes", Math.round(Number(e.target.value)))} />}</Field>
          <Field label="Day">{(p) => <input {...p} type="number" min={1} max={days} className="field num" value={task.due_day || ""} onChange={(e) => set("due_day", Math.round(Number(e.target.value)))} />}</Field>
          <Field label="Priority">{(p) => <select {...p} className="field" value={task.priority} onChange={(e) => set("priority", e.target.value as PlanTask["priority"])}>{PRIORITIES.map((v) => <option key={v} value={v}>{PRIORITY_META[v].label}</option>)}</select>}</Field>
          <Field label="Energy">{(p) => <select {...p} className="field capitalize" value={task.energy} onChange={(e) => set("energy", e.target.value as PlanTask["energy"])}>{ENERGIES.map((v) => <option key={v} value={v}>{v}</option>)}</select>}</Field>
          {waitsFor.length > 0 && (
            <p className="flex items-start gap-2 text-sm text-ink-2 sm:col-span-4"><Lock className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden /><span>Starts after {waitsFor.join(", ")}. <button type="button" className="font-medium text-violet-ink hover:underline" onClick={() => set("depends_on", [])}>Remove</button></span></p>
          )}
        </div>
      )}
    </li>
  );
}
