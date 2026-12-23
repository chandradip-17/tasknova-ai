"use client";

import { motion } from "framer-motion";
import { useDeferredValue, useMemo, useState } from "react";
import { stashGoal } from "@/client/handoff";
import { templatePlan } from "@/core/engine/template-planner";
import { sanitisePlan } from "@/core/plan";
import { formatMinutes } from "@/core/time";
import { NovaStar } from "../ui/brand";

const GOALS = ["Build a startup MVP in 14 days", "Pass my final exams in 30 days", "Learn Python in 6 weeks"];

/** The real planning engine, running in the visitor's browser. No account and no mock-up. */
export function LivePlan() {
  const [goal, setGoal] = useState(GOALS[0]!);
  const deferred = useDeferredValue(goal.trim());
  const { plan, taskCount, totalMinutes } = useMemo(() => sanitisePlan(templatePlan(deferred.length > 3 ? deferred : GOALS[0]!)), [deferred]);

  return (
    <div className="card min-w-0 p-4 shadow-pop sm:p-5">
      <label htmlFor="live-goal" className="flex items-center gap-2 text-sm font-medium"><NovaStar className="size-4 text-violet" />Type a goal and watch it become a plan</label>
      <input id="live-goal" className="field mt-2.5 !min-h-12 !text-base" value={goal} maxLength={200} onChange={(e) => setGoal(e.target.value)} />
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {GOALS.map((g) => <button key={g} type="button" aria-pressed={g === goal} onClick={() => setGoal(g)} className="rounded-lg border border-line px-2.5 py-1 text-[0.8125rem] text-ink-2 transition-colors hover:border-violet hover:text-ink aria-pressed:border-violet aria-pressed:text-ink">{g}</button>)}
      </div>
      <ol className="mt-4 grid gap-1" aria-live="polite" aria-label={`Plan with ${plan.phases.length} phases`}>
        {plan.phases.slice(0, 5).map((p, i) => (
          <motion.li key={`${plan.title}-${p.title}`} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.07, duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }} className="rounded-lg px-1 py-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate font-medium">{p.title}</span><span className="num shrink-0 text-[0.8125rem] text-ink-3">Day {p.start_day} to {p.end_day}</span></div>
            <div className="relative mt-1.5 h-1.5 rounded-full bg-sunken"><div className="absolute inset-y-0 rounded-full bg-violet" style={{ left: `${((p.start_day - 1) / plan.total_days) * 100}%`, width: `max(6px, ${((p.end_day - p.start_day + 1) / plan.total_days) * 100}%)` }} /></div>
            <p className="mt-1 truncate text-[0.8125rem] text-ink-3">{p.tasks[0]?.title}</p>
          </motion.li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm">
        <span className="num text-ink-2">{taskCount} tasks, {formatMinutes(totalMinutes)} of work</span>
        <a href="/demo?plan" onClick={() => stashGoal(goal)} className="inline-flex items-center gap-1.5 font-medium text-violet-ink hover:underline">Open it in the demo</a>
      </div>
    </div>
  );
}
