"use client";

import clsx from "clsx";
import { CalendarCheck, Clock3, Flag, Flame, Lock, Medal, RefreshCw, RotateCcw, Sparkles, Target, Timer, Trophy, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReviewResponse } from "@/app/api/ai/review/route";
import { toast } from "@/client/toast";
import { openTask } from "@/client/ui-state";
import { askAi, messageOf, run, useData, useNow, usePrefs, useWorkspace } from "@/client/workspace";
import { ACHIEVEMENTS, computeStats, CHALLENGE_XP, levelFor, totalXp, weeklyChallenge, type AchievementDef } from "@/core/engine/gamification";
import { narrate, reviewFacts } from "@/core/engine/weekly-review";
import { dayKey, formatDay, formatMinutes } from "@/core/time";
import { NovaStar } from "../../ui/brand";
import { Badge, Button, Card, CardTitle, PageHeader, Progress } from "../../ui/primitives";

export function ReviewPage() {
  const [result, setResult] = useState<ReviewResponse>(() => {
    // Facts and plain wording are ready instantly; NOVA's version replaces the wording if it arrives.
    const { data } = useWorkspace.getState();
    const prefs = data.user_preferences[0]!;
    const facts = reviewFacts({ ...data, now: new Date(), tz: prefs.timezone, workingDays: prefs.working_days });
    return { facts, narrative: narrate(facts), source: "engine" };
  });
  const [busy, setBusy] = useState(false);
  const write = useCallback(async () => {
    setBusy(true);
    try { setResult(await askAi<ReviewResponse>("review")); } catch (e) { toast.error(messageOf(e)); }
    setBusy(false);
  }, []);
  const { facts: f, narrative: n, source } = result;

  return (
    <article className="mx-auto max-w-3xl">
      <PageHeader title="Weekly review" description={`${formatDay(f.week.from, { month: "long", day: "numeric" })} to ${formatDay(f.week.to, { month: "long", day: "numeric" })}`} actions={<Button icon={source === "claude" ? RefreshCw : Sparkles} loading={busy} onClick={write}>{source === "claude" ? "Write it again" : "Ask NOVA to write it"}</Button>} />
      <section className="mb-6">
        <NovaStar className="mb-4 size-9 text-violet" />
        <p className="max-w-[24ch] wrap-anywhere text-3xl font-semibold leading-tight tracking-[-0.03em] sm:text-4xl">{n.headline}</p>
        <p className="mt-3 text-sm text-ink-3">{source === "claude" ? "Written by NOVA. Every number was checked against your data." : "Written from your data by the built-in engine."}</p>
      </section>
      <dl className="card mb-5 grid grid-cols-3 divide-x divide-line">
        {[["Tasks finished", String(f.completedCount), `${f.previousCompletedCount} last week`], ["Focus time", formatMinutes(f.focusMinutes), `${formatMinutes(f.previousFocusMinutes)} last week`], ["Still open", String(f.incompleteCount), "Due by the end of the week"]].map(([l, v, note]) => <div key={l} className="p-4 sm:p-5"><dt className="text-sm text-ink-2">{l}</dt><dd className="num mt-1 text-2xl font-semibold tracking-[-0.03em]">{v}<span className="mt-1 block text-[0.8125rem] font-normal tracking-normal text-ink-3">{note}</span></dd></div>)}
      </dl>
      <div className="grid gap-5">
        <Points title="What went well" items={n.achievements} />
        <Points title="Patterns" items={n.patterns} />
        <Points title="Worth trying next week" items={n.improvements} />
        {f.goals.length > 0 && <Card><CardTitle>Goals</CardTitle><ul className="grid gap-4">{f.goals.map((g) => <li key={g.title}><div className="mb-1.5 flex justify-between gap-4"><span className="wrap-anywhere">{g.title}</span><span className="num text-sm text-ink-3">{g.done} of {g.total} tasks</span></div><Progress value={g.percent} label={`${g.title}, ${g.percent}%`} /></li>)}</ul></Card>}
        {f.nextUp.length > 0 && <Card><CardTitle hint="By priority score">Start next week with</CardTitle><ol className="grid gap-1">{f.nextUp.map((t, i) => <li key={t.task_id}><button type="button" onClick={() => openTask(t.task_id)} className="flex w-full gap-3 rounded-lg px-2 py-2 text-left hover:bg-hover"><span className="num font-semibold text-violet-ink">{i + 1}</span><span className="min-w-0 wrap-anywhere"><span className="block font-medium">{t.title}</span><span className="block text-sm text-ink-3">{t.reason}</span></span></button></li>)}</ol></Card>}
        {f.incomplete.length > 0 && <Card><CardTitle>Carried over</CardTitle><ul className="grid gap-2">{f.incomplete.map((t) => <li key={t.title} className="flex justify-between gap-4"><span className="wrap-anywhere">{t.title}</span>{t.due && <span className={clsx("num shrink-0 text-sm", t.overdue ? "text-danger" : "text-ink-3")}>{t.overdue ? "Was due " : "Due "}{formatDay(t.due, { month: "short", day: "numeric" })}</span>}</li>)}</ul></Card>}
      </div>
    </article>
  );
}

const Points = ({ title, items }: { title: string; items: string[] }) => items.length ? <Card><CardTitle>{title}</CardTitle><ul className="grid list-disc gap-2 pl-5 marker:text-violet">{items.map((i) => <li key={i} className="max-w-[70ch] wrap-anywhere">{i}</li>)}</ul></Card> : null;

const ICONS: Record<AchievementDef["icon"], LucideIcon> = { sparkles: Sparkles, calendar: CalendarCheck, timer: Timer, flame: Flame, medal: Medal, flag: Flag, trophy: Trophy, clock: Clock3, rotate: RotateCcw, target: Target };

export function ProgressPage() {
  const now = useNow();
  const { timezone: tz, working_days } = usePrefs();
  const logs = useData((d) => d.productivity_logs);
  const tasks = useData((d) => d.tasks);
  const focus_sessions = useData((d) => d.focus_sessions);
  const goals = useData((d) => d.goals);
  const milestones = useData((d) => d.milestones);
  const unlocked = useData((d) => d.user_achievements);
  const input = useMemo(() => ({ tasks, focus_sessions, goals, milestones, productivity_logs: logs }), [tasks, focus_sessions, goals, milestones, logs]);
  const stats = useMemo(() => computeStats(input, { now, tz, workingDays: working_days }), [input, now, tz, working_days]);
  const challenge = useMemo(() => weeklyChallenge(input, now, tz), [input, now, tz]);
  const level = levelFor(totalXp(logs));
  const have = new Map(unlocked.map((u) => [u.achievement_code, u.unlocked_at]));
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (window.location.hash) document.querySelector(window.location.hash)?.scrollIntoView(); }, []);

  return (
    <>
      <PageHeader title="Progress" description="Points come from finishing and pacing. Long hours earn nothing extra." />
      <div className="mb-5 grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <section className="card relative overflow-hidden p-6">
          <NovaStar className="pointer-events-none absolute -right-10 -top-10 size-48 text-violet opacity-10" />
          <p className="text-ink-2">Level <span className="num">{level.level}</span></p>
          <h2 className="text-4xl font-semibold tracking-[-0.03em]">{level.title}</h2>
          <Progress value={level.percent} label="Progress to the next level" className="mt-6 !h-3" />
          <p className="num mt-2 flex justify-between text-sm text-ink-3"><span>{level.xp} XP</span><span>{level.next - level.xp} XP to level {level.level + 1}</span></p>
        </section>
        <Card>
          <CardTitle hint="This week's challenge" aside={<Badge tone="violet">+{CHALLENGE_XP} XP</Badge>}>{challenge.title}</CardTitle>
          <p className="text-ink-2">{challenge.description}</p>
          <Progress value={(challenge.current / challenge.target) * 100} label={challenge.title} tone={challenge.done ? "good" : "violet"} className="mt-4" />
          <div className="mt-3 flex items-center justify-between"><span className="num text-sm text-ink-3">{challenge.current} of {challenge.target}</span>
            {challenge.claimed ? <Badge tone="good">Claimed</Badge> : challenge.done && <Button size="sm" variant="primary" loading={busy} onClick={async () => { setBusy(true); const r = await run("claimChallenge", {}); setBusy(false); if (r?.xp) toast.award(`Challenge complete. +${r.xp} XP`); }}>Claim</Button>}
          </div>
        </Card>
      </div>
      <h2 className="mb-3 text-lg font-semibold">Achievements <span className="num font-normal text-ink-3">{have.size} of {ACHIEVEMENTS.length}</span></h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[...ACHIEVEMENTS].sort((a, b) => Number(have.has(b.code)) - Number(have.has(a.code))).map((a) => {
          const Icon = ICONS[a.icon];
          const at = have.get(a.code);
          const [current, target] = a.progress(stats);
          return (
            <li key={a.code} className="card flex gap-4 p-4">
              <span className={clsx("grid size-11 shrink-0 place-items-center rounded-xl", at ? "bg-violet-soft text-violet-ink" : "bg-sunken text-ink-3")}>{at ? <Icon className="size-5" aria-hidden /> : <Lock className="size-4" aria-hidden />}</span>
              <div className="min-w-0 flex-1"><h3 className={clsx("font-semibold", !at && "text-ink-2")}>{a.name}</h3><p className="text-sm text-ink-3">{a.description}</p>
                {at ? <p className="mt-1.5 text-[0.8125rem] text-good">Earned {formatDay(dayKey(at, tz), { month: "short", day: "numeric" })}</p> : <div className="mt-2.5 flex items-center gap-2.5"><Progress value={(current / target) * 100} label={`${a.name} progress`} className="!h-1.5 flex-1" /><span className="num text-xs text-ink-3">{Math.min(current, target)}/{target}</span></div>}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
