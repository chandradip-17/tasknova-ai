"use client";

import clsx from "clsx";
import { useMemo, useState } from "react";
import { demoSnapshot } from "@/client/demo-seed";
import { planDay } from "@/core/engine/planner";
import { rankTasks } from "@/core/engine/priority";
import { engineReply } from "@/core/nova";
import { addDays, atMinute, dayKey, formatMinutes, weekdayOf } from "@/core/time";
import type { Energy } from "@/core/types";
import { Markdown } from "../app/markdown";
import { DayLine } from "../app/day-line";
import { NovaStar } from "../ui/brand";
import { Segmented } from "../ui/primitives";

/** Everything here runs the product's own engines on the sample workspace. */
const TZ = "UTC";

function useSample() {
  return useMemo(() => {
    // A fixed mid-morning on the next weekday, so the page reads the same at any hour.
    let day = dayKey(new Date(), TZ);
    while ([0, 6].includes(weekdayOf(day))) day = addDays(day, 1);
    const now = atMinute(day, 570, TZ);
    return { now, day, data: demoSnapshot(now, TZ) };
  }, []);
}

export function PriorityDemo() {
  const { now, data } = useSample();
  const [energy, setEnergy] = useState<Energy>("high");
  const top = useMemo(() => rankTasks({ now, tz: TZ, tasks: data.tasks, dependencies: data.task_dependencies, energy }).filter((s) => !s.blockedBy.length && s.task.status !== "backlog").slice(0, 4), [now, data, energy]);
  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-ink-2">My energy right now</span><Segmented label="Energy" size="sm" value={energy} onChange={setEnergy} options={[{ value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }]} /></div>
      <ol className="grid gap-1" aria-live="polite">
        {top.map((s, i) => (
          <li key={s.task.id} className={clsx("grid grid-cols-[2.5rem_minmax(0,1fr)] gap-3 rounded-xl p-2.5", i === 0 && "bg-violet-soft")}>
            <span className="num text-center text-xl font-semibold text-violet-ink">{s.score}</span>
            <span><span className="block font-medium leading-snug">{s.task.title}</span><span className="mt-0.5 block text-[0.8125rem] text-ink-2">{s.reason}</span></span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function DayDemo() {
  const { now, day, data } = useSample();
  const [meetings, setMeetings] = useState(true);
  const prefs = { ...data.user_preferences[0]!, work_start_min: 540, work_end_min: 1080, timezone: TZ };
  const events = meetings ? data.calendar_events.filter((e) => dayKey(e.starts_at, TZ) === day) : [];
  const plan = planDay({ day, now, prefs, tasks: data.tasks, dependencies: data.task_dependencies, events, energy: null });
  const items = [...plan.blocks.map((b) => ({ ...b, id: b.starts_at })), ...events.map((e) => ({ id: e.id, kind: "event" as const, title: e.title, starts_at: e.starts_at, ends_at: e.ends_at }))].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return (
    <div className="card p-4 sm:p-5">
      <DayLine day={day} now={now} items={items} startMin={540} endMin={1080} timezone={TZ} interactive={false} />
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm">
        <span className="num text-ink-2" aria-live="polite">{formatMinutes(plan.scheduledMinutes)} of work, {formatMinutes(plan.breakMinutes)} of breaks, done by 18:00</span>
        <Segmented label="Meetings" size="sm" value={meetings ? "on" : "off"} onChange={(v) => setMeetings(v === "on")} options={[{ value: "on", label: "With meetings" }, { value: "off", label: "Clear day" }]} />
      </div>
    </div>
  );
}

const ASKS = ["What should I work on next?", "I have three hours. What fits?", "I'm stuck and can't get started"];

export function NovaDemo() {
  const { now, data } = useSample();
  const [ask, setAsk] = useState(ASKS[0]!);
  const answer = useMemo(() => engineReply(ask, data, now), [ask, data, now]);
  return (
    <div className="card p-4 sm:p-6">
      <div className="flex flex-wrap gap-2">{ASKS.map((a) => <button key={a} type="button" aria-pressed={a === ask} onClick={() => setAsk(a)} className="rounded-xl border border-line px-3.5 py-2 text-left text-sm transition-colors hover:border-violet aria-pressed:border-violet aria-pressed:bg-violet-soft">{a}</button>)}</div>
      <div className="mt-5 grid gap-4" aria-live="polite">
        <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-violet-soft px-4 py-2.5">{ask}</p>
        <div key={ask} className="rise flex gap-3"><NovaStar className="mt-0.5 size-6 text-violet" /><div className="prose-nova min-w-0"><Markdown text={answer.reply} /></div></div>
      </div>
      <p className="mt-5 border-t border-line pt-3 text-[0.8125rem] text-ink-3">Live answer from the built-in engine, using the sample workspace. With a Claude API key, NOVA writes its own replies and proposes changes you can accept.</p>
    </div>
  );
}
