"use client";

import { CalendarPlus, CheckCheck, CircleHelp, Flame, HeartHandshake, LifeBuoy, ListPlus, Play, Sparkles, Target } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { openQuickAdd, openTask } from "@/client/ui-state";
import { completeTask, run, useData, useNow, usePrefs, useProfile, useRanked } from "@/client/workspace";
import { activeDays, computeStreak, goalProgress } from "@/core/engine/analytics";
import { detectNudges, type Nudge } from "@/core/engine/procrastination";
import { analyseRescue } from "@/core/engine/rescue";
import { atMinute, dayKey, formatDay, formatMinutes, minuteOfDay, weekdayOf, addDays } from "@/core/time";
import { Button, Card, CardTitle, EmptyState, LinkButton, PageHeader, Progress } from "../../ui/primitives";
import { NovaStar } from "../../ui/brand";
import { DayLine, useDayItems } from "../day-line";
import { ScoreBreakdown, TaskRow, useStartFocus } from "../task-bits";

export function TodayPage() {
  const now = useNow();
  const prefs = usePrefs();
  const profile = useProfile();
  const ranked = useRanked(now);
  const tasks = useData((d) => d.tasks);
  const goals = useData((d) => d.goals);
  const today = dayKey(now, prefs.timezone);
  const items = useDayItems(today);
  const ready = ranked.filter((s) => !s.blockedBy.length && s.task.status !== "backlog");
  const top = ready[0];
  const doneToday = tasks.filter((t) => t.completed_at && dayKey(t.completed_at, prefs.timezone) === today);
  const hour = minuteOfDay(now, prefs.timezone) / 60;
  const greeting = hour < 5 ? "Still up" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const dueToday = ranked.filter((s) => s.task.due_at && dayKey(s.task.due_at, prefs.timezone) === today).length;

  if (!ranked.length && !doneToday.length && !goals.length) return <FirstRun name={profile.display_name} />;

  return (
    <>
      <PageHeader
        title={`${greeting}${profile.display_name ? `, ${profile.display_name.split(" ")[0]}` : ""}`}
        description={`${formatDay(today, { weekday: "long", month: "long", day: "numeric" })}. ${dueToday ? `${dueToday} due today` : "Nothing due today"}${doneToday.length ? `, ${doneToday.length} done so far` : ""}.`}
      />
      <Card className="mb-5" aria-label="Your day">
        <DayLine day={today} now={now} items={items} startMin={prefs.work_start_min} endMin={prefs.work_end_min} timezone={prefs.timezone} />
        {!items.some((i) => i.kind === "task") && <LinkButton href="/app/planner" variant="primary" icon={CalendarPlus} className="mt-3">Plan my day</LinkButton>}
      </Card>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <div className="grid content-start gap-5">
          {top ? <NextUp key={top.task.id} scored={top} /> : (
            <Card><EmptyState icon={CheckCheck} title="You're clear" action={<Button icon={ListPlus} onClick={() => openQuickAdd()}>Add a task</Button>}>Nothing is waiting for you right now. Enjoy it, or line up what&apos;s next.</EmptyState></Card>
          )}
          {ready.length > 1 && (
            <Card className="!px-2 sm:!px-3">
              <div className="px-3"><CardTitle aside={<Link href="/app/tasks" className="inline-flex items-center gap-1 text-sm font-medium text-violet-ink hover:underline">All tasks</Link>}>After that</CardTitle></div>
              <div className="grid">{ready.slice(1, 6).map((s) => <TaskRow key={s.task.id} task={s.task} scored={s} now={now} />)}</div>
            </Card>
          )}
          {doneToday.length > 0 && (
            <Card className="!px-2 sm:!px-3">
              <div className="px-3"><CardTitle>Done today</CardTitle></div>
              <div className="grid">{doneToday.map((t) => <TaskRow key={t.id} task={t} now={now} />)}</div>
            </Card>
          )}
        </div>
        <div className="grid content-start gap-5">
          <RescueNotice now={now} />
          <Nudges now={now} />
          <StreakCard now={now} />
          <GoalsCard />
        </div>
      </div>
    </>
  );
}

function NextUp({ scored }: { scored: ReturnType<typeof useRanked>[number] }) {
  const startFocus = useStartFocus();
  const [why, setWhy] = useState(false);
  const { task } = scored;
  return (
    <section className="relative overflow-hidden rounded-2xl border border-violet/40 bg-raised p-5 shadow-card sm:p-6">
      <NovaStar className="pointer-events-none absolute -right-10 -top-12 size-44 text-violet opacity-[0.09]" />
      <h2 className="flex items-center gap-2 text-sm font-medium text-violet-ink"><NovaStar className="size-4" />Do this next</h2>
      <button type="button" onClick={() => openTask(task.id)} className="mt-2 block text-left text-xl font-semibold leading-snug wrap-anywhere tracking-[-0.02em] hover:underline sm:text-2xl">{task.title}</button>
      <p className="mt-2 max-w-[60ch] text-ink-2">{scored.reason} It should take about {formatMinutes(task.estimate_minutes)}.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" icon={Play} onClick={() => startFocus(task.id)}>Start focus</Button>
        <Button icon={CheckCheck} onClick={() => void completeTask(task.id)}>Mark done</Button>
        <Button variant="ghost" icon={CircleHelp} aria-expanded={why} onClick={() => setWhy(!why)}>Why this?</Button>
      </div>
      {why && <div className="rise mt-4"><ScoreBreakdown scored={scored} /></div>}
    </section>
  );
}

function RescueNotice({ now }: { now: Date }) {
  const prefs = usePrefs();
  const tasks = useData((d) => d.tasks);
  const dependencies = useData((d) => d.task_dependencies);
  const events = useData((d) => d.calendar_events);
  const report = useMemo(() => analyseRescue({ now, prefs, tasks, dependencies, events }), [now, prefs, tasks, dependencies, events]);
  if (!report.proposals.length) return null;
  const n = report.proposals.length;
  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold"><LifeBuoy className="size-[1.125rem] text-warn" aria-hidden />Task Rescue</h2>
      <p className="mt-1.5 text-sm text-ink-2">{report.atRisk.length ? `${report.atRisk.length} ${report.atRisk.length === 1 ? "deadline looks" : "deadlines look"} unrealistic with the time you have.` : `${n} overdue ${n === 1 ? "task needs" : "tasks need"} a new date.`} There {n === 1 ? "is one suggestion" : `are ${n} suggestions`} to review.</p>
      <LinkButton href="/app/planner#rescue" size="sm" className="mt-3">Review</LinkButton>
    </Card>
  );
}

function Nudges({ now }: { now: Date }) {
  const tasks = useData((d) => d.tasks);
  const prefs = usePrefs();
  const startFocus = useStartFocus();
  const [hidden, setHidden] = useState<string[]>([]);
  const nudge = useMemo(() => detectNudges(tasks, now), [tasks, now]).find((n) => !hidden.includes(n.id));
  if (!nudge) return null;
  const act: Record<Nudge["actions"][number], { label: string; run: () => void }> = {
    split: { label: "Split it", run: () => openTask(nudge.task_id) },
    focus: { label: "Try 10 minutes", run: () => startFocus(nudge.task_id!) },
    reschedule: {
      label: "Give it a date",
      run: () => {
        let day = addDays(dayKey(now, prefs.timezone), 2);
        while (!prefs.working_days.includes(weekdayOf(day))) day = addDays(day, 1);
        void run("updateTask", { id: nudge.task_id!, due_at: atMinute(day, Math.min(prefs.work_end_min, 1439), prefs.timezone).toISOString() });
      },
    },
    archive: { label: "Let it go", run: () => void run("moveTask", { id: nudge.task_id!, status: "archived" }) },
  };
  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold"><HeartHandshake className="size-[1.125rem] text-violet-ink" aria-hidden />A gentle nudge</h2>
      <p className="mt-1.5 font-medium wrap-anywhere">{nudge.title}</p>
      <p className="mt-1 text-sm text-ink-2 wrap-anywhere">{nudge.message}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {nudge.actions.map((a, i) => <Button key={a} size="sm" variant={i === 0 ? "nova" : "ghost"} onClick={act[a].run}>{act[a].label}</Button>)}
        <Button size="sm" variant="ghost" onClick={() => setHidden([...hidden, nudge.id])}>Not now</Button>
      </div>
    </Card>
  );
}

function StreakCard({ now }: { now: Date }) {
  const tasks = useData((d) => d.tasks);
  const focus_sessions = useData((d) => d.focus_sessions);
  const { timezone: tz, working_days } = usePrefs();
  const today = dayKey(now, tz);
  const active = useMemo(() => activeDays({ tasks, focus_sessions, tz }), [tasks, focus_sessions, tz]);
  const streak = computeStreak(active, today, working_days);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return (
    <Card>
      <div className="flex items-center gap-3">
        <Flame className={streak.current ? "size-6 text-warn" : "size-6 text-ink-3"} aria-hidden />
        <div><h2 className="font-semibold"><span className="num">{streak.current}</span>-day streak</h2><p className="text-sm text-ink-3">{streak.activeToday ? "Today counts already." : "One task or focus session keeps it going."}</p></div>
      </div>
      <ul className="mt-4 grid grid-cols-7 gap-1.5" aria-label="Last seven days">
        {week.map((d) => (
          <li key={d} className="grid justify-items-center gap-1 text-xs text-ink-3">
            <span className={`h-7 w-full rounded-md ${active.has(d) ? "bg-violet" : working_days.includes(weekdayOf(d)) ? "bg-violet-soft" : "border border-dashed border-line-strong"}`} />
            <span aria-hidden>{formatDay(d, { weekday: "narrow" })}</span><span className="sr-only">{formatDay(d)}: {active.has(d) ? "active" : working_days.includes(weekdayOf(d)) ? "no activity" : "day off"}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function GoalsCard() {
  const goals = useData((d) => d.goals).filter((g) => g.status === "active").slice(0, 3);
  const tasks = useData((d) => d.tasks);
  return (
    <Card>
      <CardTitle aside={<Link href="/app/goals" className="text-sm font-medium text-violet-ink hover:underline">All goals</Link>}>Goals</CardTitle>
      {goals.length === 0 ? <LinkButton href="/app/goals/new" size="sm" icon={Target}>Set a goal</LinkButton> : (
        <ul className="grid gap-4">
          {goals.map((g) => {
            const p = goalProgress(g.id, tasks);
            return <li key={g.id}><Link href={`/app/goals/${g.id}`} className="group block"><span className="mb-1.5 flex items-baseline justify-between gap-3"><span className="font-medium leading-snug wrap-anywhere group-hover:underline">{g.title}</span><span className="num text-sm text-ink-3">{p.percent}%</span></span><Progress value={p.percent} label={`${g.title} progress`} /></Link></li>;
          })}
        </ul>
      )}
    </Card>
  );
}

function FirstRun({ name }: { name: string }) {
  return (
    <div className="mx-auto grid max-w-2xl gap-6 pt-6 sm:pt-14">
      <NovaStar className="size-12 text-violet" />
      <div>
        <h1 className="text-3xl font-semibold sm:text-4xl">What do you want to make happen{name ? `, ${name.split(" ")[0]}` : ""}?</h1>
        <p className="mt-3 text-lg text-ink-2">Describe a goal in your own words. NOVA turns it into phases and tasks, and nothing is saved until you approve it.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <LinkButton href="/app/goals/new" variant="primary" size="lg" icon={Sparkles}>Turn a goal into a plan</LinkButton>
        <Button size="lg" icon={ListPlus} onClick={() => openQuickAdd()}>Just add a task</Button>
      </div>
      <p className="flex items-center gap-2 text-sm text-ink-3">Press N anywhere to add a task, or Ctrl K to jump around.</p>
    </div>
  );
}
