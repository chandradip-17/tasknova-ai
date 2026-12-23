"use client";

import { ArrowLeft, Check, CircleCheckBig, Flag, Info, Mic, MicOff, Plus, Sparkles, Target, Trash2, Trophy, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { PlanResponse } from "@/app/api/ai/plan/route";
import { clearGoal, peekGoal } from "@/client/handoff";
import { toast } from "@/client/toast";
import { openQuickAdd, useUi } from "@/client/ui-state";
import { useVoice } from "@/client/voice";
import { announceUnlocks, askAi, messageOf, run, useData, useNow, usePrefs, useRanked } from "@/client/workspace";
import { goalProgress } from "@/core/engine/analytics";
import { sanitisePlan, type PlanDraft } from "@/core/plan";
import { dayKey, daysBetween, formatDay, formatMinutes } from "@/core/time";
import type { Goal } from "@/core/types";
import { NovaStar } from "../../ui/brand";
import { Badge, Button, ConfirmButton, EmptyState, IconButton, LinkButton, PageHeader, Progress, Segmented } from "../../ui/primitives";
import { PlanEditor } from "../plan-editor";
import { TaskRow } from "../task-bits";

export function GoalsPage() {
  const goals = useData((d) => d.goals);
  const [show, setShow] = useState<Goal["status"]>("active");
  const visible = goals.filter((g) => g.status === show);
  return (
    <>
      <PageHeader title="Goals" description="The bigger things your daily tasks add up to." actions={<LinkButton href="/app/goals/new" variant="primary" icon={Sparkles}>New goal</LinkButton>} />
      <Segmented label="Show goals" value={show} onChange={setShow} className="mb-4" options={[{ value: "active", label: "Active" }, { value: "completed", label: "Completed" }, { value: "archived", label: "Archived" }]} />
      {visible.length === 0 ? <div className="card"><EmptyState icon={Target} title={show === "active" ? "No active goals" : `No ${show} goals`} action={show === "active" && <LinkButton href="/app/goals/new" variant="primary" icon={Sparkles}>Turn a goal into a plan</LinkButton>}>{show === "active" ? "Learn something, launch something, finish something. Describe it and NOVA drafts the route." : "They'll be listed here."}</EmptyState></div>
        : <div className="grid gap-4 md:grid-cols-2">{visible.map((g) => <GoalCard key={g.id} goal={g} />)}</div>}
    </>
  );
}

function GoalCard({ goal }: { goal: Goal }) {
  const now = useNow();
  const { timezone } = usePrefs();
  const tasks = useData((d) => d.tasks);
  const all = useData((d) => d.milestones);
  const milestones = useMemo(() => all.filter((m) => m.goal_id === goal.id).sort((a, b) => a.position - b.position), [all, goal.id]);
  const p = goalProgress(goal.id, tasks);
  const left = goal.target_date ? daysBetween(dayKey(now, timezone), goal.target_date) : null;
  const current = milestones.find((m) => !m.completed_at);
  return (
    <Link href={`/app/goals/${goal.id}`} className="card block p-5 transition-colors hover:border-line-strong">
      <div className="flex items-start justify-between gap-4"><h2 className="text-lg font-semibold leading-snug wrap-anywhere">{goal.title}</h2><span className="num text-lg font-semibold text-violet-ink">{p.percent}%</span></div>
      <p className="num mt-1 text-sm text-ink-3">{p.done} of {p.total} tasks{left !== null && goal.status === "active" ? (left >= 0 ? `, ${left} days left` : `, ${-left} days past target`) : ""}</p>
      {milestones.length > 0 ? (
        <div className="mt-4 flex gap-1" role="img" aria-label={`${milestones.filter((m) => m.completed_at).length} of ${milestones.length} milestones finished`}>
          {milestones.map((m) => { const mine = tasks.filter((t) => t.milestone_id === m.id); const done = mine.length ? mine.filter((t) => t.completed_at).length / mine.length : m.completed_at ? 1 : 0; return <span key={m.id} className="h-2 flex-1 overflow-hidden rounded-full bg-violet-soft" title={m.title}><span className="block h-full origin-left bg-violet" style={{ transform: `scaleX(${done})` }} /></span>; })}
        </div>
      ) : <Progress value={p.percent} label="Progress" className="mt-4" />}
      {current && <p className="mt-3 text-sm text-ink-2 wrap-anywhere">Now: {current.title}</p>}
    </Link>
  );
}

export function GoalPage({ id }: { id: string }) {
  const router = useRouter();
  const now = useNow();
  const { timezone } = usePrefs();
  const goal = useData((d) => d.goals.find((g) => g.id === id));
  const tasks = useData((d) => d.tasks);
  const all = useData((d) => d.milestones);
  const ranked = useRanked(now);
  const scores = useMemo(() => new Map(ranked.map((s) => [s.task.id, s])), [ranked]);
  const milestones = useMemo(() => all.filter((m) => m.goal_id === id).sort((a, b) => a.position - b.position), [all, id]);
  if (!goal) return <EmptyState icon={Target} title="This goal doesn't exist" action={<LinkButton href="/app/goals">Back to goals</LinkButton>}>It may have been deleted.</EmptyState>;

  const mine = tasks.filter((t) => t.goal_id === id && t.status !== "archived").sort((a, b) => (a.due_at ?? "9").localeCompare(b.due_at ?? "9") || a.position - b.position);
  const loose = mine.filter((t) => !t.milestone_id);
  const p = goalProgress(id, tasks);
  const remaining = mine.filter((t) => !t.completed_at).reduce((n, t) => n + t.estimate_minutes, 0);
  const left = goal.target_date ? daysBetween(dayKey(now, timezone), goal.target_date) : null;

  return (
    <>
      <Link href="/app/goals" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Goals</Link>
      <PageHeader title={goal.title} description={goal.description === goal.title ? undefined : goal.description} actions={goal.status === "active" ? <>
        <Button icon={Plus} onClick={() => openQuickAdd({ goal_id: id, milestone_id: milestones.find((m) => !m.completed_at)?.id })}>Add task</Button>
        <Button variant={p.percent === 100 ? "primary" : "secondary"} icon={Trophy} onClick={async () => { const r = await run("completeGoal", { id }); if (r) { toast.success(r.xp ? `Goal complete. +${r.xp} XP` : "Goal complete."); announceUnlocks(r.unlocked); } }}>Complete goal</Button>
      </> : <Button onClick={() => void run("updateGoal", { id, status: "active" })}>Reopen goal</Button>} />

      <div className="card mb-5 p-5">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <p><span className="num text-4xl font-semibold tracking-[-0.03em]">{p.percent}%</span> <span className="text-ink-2">of the work done</span></p>
          <p className="num text-sm text-ink-2">{formatMinutes(remaining)} left{goal.target_date ? `, target ${formatDay(goal.target_date)}${left !== null && left >= 0 ? ` (${left} days)` : ""}` : ""}</p>
        </div>
        <Progress value={p.percent} label={`${goal.title} progress`} className="!h-3" />
      </div>

      <div className="grid gap-5">
        {milestones.map((m, i) => {
          const items = mine.filter((t) => t.milestone_id === m.id);
          const done = items.filter((t) => t.completed_at).length;
          return (
            <section key={m.id} className="card p-2 pt-4">
              <div className="mb-2 flex items-start gap-3 px-3">
                <span className={`num mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold ${m.completed_at ? "bg-good text-bg" : "bg-violet-soft text-violet-ink"}`}>{m.completed_at ? <Check className="size-4" aria-label="Finished" /> : i + 1}</span>
                <div className="min-w-0 flex-1 wrap-anywhere"><h2 className="font-semibold">{m.title}</h2><p className="text-sm text-ink-2">{m.description}</p></div>
                <p className="num whitespace-nowrap text-right text-sm text-ink-3">{done}/{items.length}{m.target_date && <span className="block">by {formatDay(m.target_date, { month: "short", day: "numeric" })}</span>}</p>
              </div>
              {items.map((t) => <TaskRow key={t.id} task={t} scored={scores.get(t.id)} now={now} />)}
              {items.length === 0 && <p className="px-3 pb-3 text-sm text-ink-3">No tasks in this milestone.</p>}
            </section>
          );
        })}
        {(loose.length > 0 || !milestones.length) && (
          <section className="card p-2 pt-4"><h2 className="mb-2 px-3 font-semibold">{milestones.length ? "Other tasks" : "Tasks"}</h2>{loose.map((t) => <TaskRow key={t.id} task={t} scored={scores.get(t.id)} now={now} />)}{!loose.length && <EmptyState icon={Flag} title="No tasks yet" action={<Button icon={Plus} onClick={() => openQuickAdd({ goal_id: id })}>Add the first task</Button>}>Small, concrete steps work best.</EmptyState>}</section>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {goal.status !== "archived" && <Button variant="ghost" size="sm" onClick={() => void run("updateGoal", { id, status: "archived" })}>Archive goal</Button>}
        <ConfirmButton variant="ghost" size="sm" icon={Trash2} title="Delete this goal and its tasks?" body={`“${goal.title}”, its milestones and all ${mine.length} of its tasks will be removed. This can't be undone. Archiving keeps everything.`} confirm="Delete everything" onConfirm={async () => { if ((await run("deleteGoal", { id, with_tasks: true })) !== undefined) router.push("/app/goals"); }}>Delete goal</ConfirmButton>
      </div>
    </>
  );
}

const EXAMPLES = ["Prepare for my final examinations in 30 days", "Build a startup MVP in 14 days", "Learn Python in 30 days", "Prepare for a hackathon next week", "Launch a portfolio website", "Complete a research project in 6 weeks"];
const THINKING = ["Working out what this really takes", "Breaking it into phases", "Estimating the time", "Checking it against your working hours"];

/** Goal-to-Execution: describe → review → approve. Nothing is written before approval. */
export function NewGoalPage() {
  const router = useRouter();
  const prefs = usePrefs();
  const [goal, setGoal] = useState(peekGoal);
  useEffect(clearGoal, []);
  const [days, setDays] = useState("");
  const [busy, setBusy] = useState<"plan" | "revise" | "save" | null>(null);
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<PlanResponse | null>(null);
  const [plan, setPlan] = useState<PlanDraft | null>(null);
  const [change, setChange] = useState("");
  const [error, setError] = useState<string | null>(null);
  const today = dayKey(new Date(), prefs.timezone);
  const voice = useVoice(useCallback((t: string) => setGoal(t), []));

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, THINKING.length - 1)), 2500);
    return () => { clearInterval(timer); setStep(0); };
  }, [busy]);

  const check = useMemo(() => (plan ? sanitisePlan(plan, prefs, today) : null), [plan, prefs, today]);

  async function generate(revision = false) {
    if (goal.trim().length < 4) return setError("Describe your goal in a few words.");
    setError(null);
    setBusy(revision ? "revise" : "plan");
    try {
      const response = await askAi<PlanResponse>("plan", { goal, days: days ? Number(days) : null, revision: revision && plan ? { current: plan, request: change } : null });
      setResult(response);
      setPlan(response.plan);
      useUi.setState({ planGenerated: true });
      if (revision && response.source === "claude") { setChange(""); toast.success("Plan revised."); }
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(null);
  }

  async function approve() {
    setBusy("save");
    const saved = await run("approvePlan", { draft: plan!, goal_text: goal, source: result!.source });
    setBusy(null);
    if (!saved) return;
    toast.success(`${saved.tasks} tasks added to your workspace.`);
    router.push(`/app/goals/${saved.goal_id}`);
  }

  if (plan && result && check) {
    return (
      <>
        <PageHeader title="Review the plan" description="This is a draft. Change or remove anything, then approve it." />
        <section className="card mb-4 p-5">
          <div className="flex flex-wrap items-center gap-2">
            {result.source === "claude" ? <Badge tone="violet"><NovaStar className="size-3.5" />Written by NOVA</Badge> : <Badge>Built-in template</Badge>}
            <Badge tone="blue">{plan.total_days} days</Badge><Badge>{check.taskCount} tasks</Badge><Badge>{formatMinutes(check.totalMinutes)} of work</Badge>
          </div>
          <label htmlFor="plan-title" className="sr-only">Goal title</label>
          <input id="plan-title" className="mt-3 w-full rounded-lg bg-transparent text-xl font-semibold tracking-[-0.02em]" value={plan.title} maxLength={160} onChange={(e) => setPlan({ ...plan, title: e.target.value })} />
          <p className="mt-1 max-w-[70ch] text-ink-2">{plan.summary}</p>
          {plan.assumptions.length > 0 && <div className="mt-4 text-sm"><h3 className="font-medium">What this assumes</h3><ul className="mt-1 grid list-disc gap-1 pl-5 text-ink-2">{plan.assumptions.map((a) => <li key={a}>{a}</li>)}</ul></div>}
          {result.notice && <p className="mt-4 flex items-start gap-2 rounded-xl bg-sunken p-3 text-sm text-ink-2"><Info className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden />{result.notice}</p>}
          {check.warnings.map((w) => <p key={w} className="mt-3 flex items-start gap-2 rounded-xl bg-warn-soft p-3 text-sm text-warn"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{w}</p>)}
        </section>
        <PlanEditor plan={plan} today={today} onChange={setPlan} />
        {result.source === "claude" && (
          <form className="card mt-4 flex flex-wrap items-end gap-3 p-4" onSubmit={(e) => { e.preventDefault(); if (change.trim().length > 1) void generate(true); }}>
            <div className="min-w-[14rem] flex-1"><label htmlFor="change" className="mb-1.5 block text-sm font-medium">Ask NOVA to change it</label><input id="change" className="field" placeholder="Make it lighter on weekdays" value={change} maxLength={500} onChange={(e) => setChange(e.target.value)} /></div>
            <Button type="submit" variant="nova" icon={Sparkles} loading={busy === "revise"}>Revise</Button>
          </form>
        )}
        {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
        <div className="sticky bottom-20 z-20 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-strong bg-overlay p-3 shadow-pop md:bottom-4">
          <p className="px-2 text-sm text-ink-2 max-sm:hidden">Nothing has been saved yet.</p>
          <div className="flex flex-1 justify-end gap-2"><Button variant="ghost" onClick={() => { setPlan(null); setResult(null); }}>Discard</Button><Button variant="primary" icon={CircleCheckBig} loading={busy === "save"} disabled={!check.taskCount} onClick={approve}>Approve {check.taskCount} tasks</Button></div>
        </div>
      </>
    );
  }

  return (
    <div className="mx-auto max-w-2xl pt-2 sm:pt-8">
      <NovaStar className={`mb-5 size-10 text-violet ${busy ? "animate-pulse" : ""}`} />
      <h1 className="text-3xl font-semibold sm:text-4xl">What do you want to achieve?</h1>
      <p className="mt-2 text-lg text-ink-2">NOVA drafts the phases, tasks, estimates and deadlines. You decide what stays.</p>
      <form className="mt-6 grid gap-4" onSubmit={(e) => { e.preventDefault(); void generate(); }}>
        <div className="relative">
          <label htmlFor="goal" className="sr-only">Your goal</label>
          <textarea id="goal" autoFocus rows={3} maxLength={1000} disabled={busy !== null} aria-invalid={!!error} aria-describedby={error ? "goal-error" : undefined} className="field !rounded-2xl !p-4 !pr-14 !text-lg" placeholder="I want to prepare for my final examinations in 30 days" value={goal} onChange={(e) => { setGoal(e.target.value); setError(null); }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void generate(); } }} />
          {voice.supported && <IconButton label={voice.listening ? "Stop listening" : "Speak your goal"} icon={voice.listening ? MicOff : Mic} active={voice.listening} onClick={voice.toggle} className="absolute right-2.5 top-2.5" />}
        </div>
        {error && <p id="goal-error" role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-ink-2">Days available <input type="number" min={1} max={365} inputMode="numeric" className="field num !w-24" placeholder="Auto" value={days} onChange={(e) => setDays(e.target.value)} disabled={busy !== null} /></label>
          <Button type="submit" variant="primary" size="lg" icon={Sparkles} loading={busy === "plan"} className="ml-auto">{busy ? "Planning" : "Create a plan"}</Button>
        </div>
      </form>
      {busy ? <p role="status" className="mt-8 text-ink-2">{THINKING[step]}…</p> : (
        <div className="mt-10">
          <h2 className="mb-2 text-sm text-ink-3">Or start from one of these</h2>
          <ul className="flex flex-wrap gap-2">{EXAMPLES.map((e) => <li key={e}><button type="button" className="rounded-xl border border-line bg-raised px-3.5 py-2 text-left text-sm transition-colors hover:border-violet" onClick={() => setGoal(e)}>{e}</button></li>)}</ul>
        </div>
      )}
    </div>
  );
}
