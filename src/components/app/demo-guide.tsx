"use client";

import clsx from "clsx";
import { Check, ChevronDown, RotateCcw, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useUi } from "@/client/ui-state";
import { resetDemo, useData } from "@/client/workspace";
import { IconButton, LinkButton } from "../ui/primitives";

const KEY = "tasknova.demo.guide";

/** The three-minute story. Each step ticks itself off when it has really happened. */
export function DemoGuide() {
  const pathname = usePathname();
  const planned = useUi((s) => s.planGenerated);
  const goals = useData((d) => d.goals);
  const tasks = useData((d) => d.tasks);
  const blocks = useData((d) => d.schedule_blocks);
  const sessions = useData((d) => d.focus_sessions);
  const [state, setState] = useState<{ startedAt: string; seen: string[]; hidden: boolean }>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
      if (saved?.startedAt) return saved;
    } catch { /* start again */ }
    return { startedAt: new Date().toISOString(), seen: [], hidden: false };
  });
  const [open, setOpen] = useState(false);
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* this page only */ } }, [state]);

  const since = state.startedAt;
  const done = useMemo(() => {
    const approved = goals.some((g) => g.created_at >= since);
    const completed = tasks.some((t) => t.completed_at && t.completed_at >= since);
    return { goal: planned || approved, approve: approved, priority: state.seen.includes("priority"), schedule: blocks.some((b) => b.created_at >= since), focus: sessions.some((s) => s.created_at >= since), complete: completed, analytics: state.seen.includes("analytics") };
  }, [goals, tasks, blocks, sessions, planned, since, state.seen]);

  // Reading steps count once their page is open at the right moment in the story.
  const visit = pathname === "/app/tasks" && done.approve && !done.priority ? "priority" : pathname === "/app/analytics" && done.complete && !done.analytics ? "analytics" : null;
  if (visit) setState({ ...state, seen: [...state.seen, visit] });

  const steps = [
    { key: "goal" as const, title: "Give NOVA an ambitious goal", href: "/app/goals/new" },
    { key: "approve" as const, title: "Review the plan, then approve it", href: "/app/goals/new" },
    { key: "priority" as const, title: "See what comes first, and why", href: "/app/tasks" },
    { key: "schedule" as const, title: "Fit it into today", href: "/app/planner" },
    { key: "focus" as const, title: "Run a one-minute focus session", href: "/app/focus" },
    { key: "complete" as const, title: "Finish a task", href: "/app" },
    { key: "analytics" as const, title: "Watch the insights update", href: "/app/analytics" },
  ];
  const at = steps.findIndex((s) => !done[s.key]);
  const current = steps[at];
  if (state.hidden) return null;

  return (
    <section aria-label="Guided demo" className="mb-5 rounded-2xl border border-violet/40 bg-violet-soft">
      <div className="flex items-center gap-2 py-2 sm:gap-3 pl-4 pr-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronDown className={clsx("size-4 shrink-0 text-violet-ink transition-transform", !open && "-rotate-90")} aria-hidden />
          <span className="min-w-0"><span className="block text-[0.8125rem] text-violet-ink">{current ? <><span className="max-sm:hidden">Sample workspace,</span><span className="sm:hidden">Demo,</span> step {at + 1} of {steps.length}</> : "Tour complete"}</span><span className="block font-medium leading-snug">{current?.title ?? "Goal to finished work, all from real activity"}</span></span>
        </button>
        {current && !(pathname === current.href) && <LinkButton href={current.href} variant="primary" size="sm">Go there</LinkButton>}
        <IconButton className="max-sm:hidden" label="Restart with fresh sample data" icon={RotateCcw} onClick={() => { resetDemo(); useUi.setState({ planGenerated: false }); setState({ startedAt: new Date().toISOString(), seen: [], hidden: false }); }} />
        <IconButton label="Hide the guide" icon={X} onClick={() => setState({ ...state, hidden: true })} />
      </div>
      {open && (
        <ol className="grid gap-1 border-t border-violet/25 px-4 py-3 sm:grid-cols-2">
          {steps.map((s, i) => (
            <li key={s.key} className={clsx("flex items-center gap-2.5 text-sm", done[s.key] ? "text-ink-3" : i === at ? "font-medium" : "text-ink-2")}>
              <span className={clsx("num grid size-5 shrink-0 place-items-center rounded-full text-xs font-semibold", done[s.key] ? "bg-good text-bg" : i === at ? "bg-primary text-on-primary" : "bg-raised text-ink-3")}>{done[s.key] ? <Check className="size-3" aria-label="Done" /> : i + 1}</span>{s.title}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
