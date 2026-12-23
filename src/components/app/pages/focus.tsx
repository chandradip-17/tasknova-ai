"use client";

import { Check, Coffee, Maximize2, Minimize2, Pause, Play, Square, Timer, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { beginBreak, beginFocus, discard, finishFocus, pause, resume, useFocus, useTick } from "@/client/focus";
import { useData, useNow, usePrefs, useRanked } from "@/client/workspace";
import { checkTimer, elapsedMs, formatCountdown, plannedMs, remainingMs, type FocusTimer } from "@/core/focus-timer";
import { dayKey, formatClock, formatMinutes, relativeDay } from "@/core/time";
import { Badge, Button, Card, CardTitle, EmptyState, Field, IconButton, PageHeader, Segmented } from "../../ui/primitives";

export function FocusPage() {
  const timer = useFocus((s) => s.timer);
  const stage = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFull = () => void (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen().catch(() => undefined));

  return (
    <>
      <PageHeader title="Focus" description="One task, one timer. Pausing stops the clock, and only real minutes are recorded." />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <div ref={stage} className="card relative grid min-h-[30rem] place-items-center bg-raised p-6 [&:fullscreen]:rounded-none [&:fullscreen]:border-0">
          {typeof document !== "undefined" && document.fullscreenEnabled && <IconButton label={full ? "Leave full screen" : "Full screen"} icon={full ? Minimize2 : Maximize2} onClick={toggleFull} className="absolute right-3 top-3" />}
          {timer ? <Running timer={timer} /> : <Setup />}
        </div>
        <History />
      </div>
    </>
  );
}

function Dial({ value, children, tone }: { value: number; children: React.ReactNode; tone: "violet" | "blue" }) {
  const r = 132;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-[min(18rem,72vw)] place-items-center">
      <svg viewBox="0 0 288 288" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="144" cy="144" r={r} fill="none" strokeWidth="10" className={tone === "violet" ? "stroke-violet-soft" : "stroke-blue-soft"} />
        <circle cx="144" cy="144" r={r} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value)} className={tone === "violet" ? "stroke-violet" : "stroke-blue"} />
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}

function Running({ timer }: { timer: FocusTimer }) {
  const running = timer.running_since !== null;
  const now = useTick(running);
  const task = useData((d) => d.tasks.find((t) => t.id === timer.task_id));
  const allSubtasks = useData((d) => d.subtasks);
  const nextStep = useMemo(() => allSubtasks.filter((s) => s.task_id === timer.task_id && !s.done).sort((a, b) => a.position - b.position)[0], [allSubtasks, timer.task_id]);
  const isBreak = timer.phase === "break";

  if (checkTimer(timer, now).state === "unattended" && running) {
    return (
      <EmptyState icon={isBreak ? Coffee : Timer} title={isBreak ? "Your break ended a while ago" : "This session ended while you were away"} action={isBreak
        ? <Button variant="primary" onClick={discard}>Back to work</Button>
        : <><Button variant="primary" icon={Check} onClick={() => void finishFocus()}>Yes, count {formatMinutes(timer.planned_minutes)}</Button><Button onClick={discard}>No, discard it</Button></>}>
        {isBreak ? "Start a new session whenever you're ready." : `Did you focus for the full ${formatMinutes(timer.planned_minutes)}? It's only recorded if you say so.`}
      </EmptyState>
    );
  }

  const left = remainingMs(timer, now);
  return (
    <div className="grid justify-items-center gap-6 text-center">
      <div className="max-w-md wrap-anywhere">
        <p className="text-sm text-ink-3">{isBreak ? "Break" : running ? "Focusing on" : "Paused"}</p>
        <h2 className="mt-1 text-xl font-semibold">{isBreak ? "Look away from the screen" : (task?.title ?? "Open focus")}</h2>
        {nextStep && !isBreak && <p className="mt-1 text-sm text-ink-2">Next step: {nextStep.title}</p>}
      </div>
      <Dial value={elapsedMs(timer, now) / plannedMs(timer)} tone={isBreak ? "blue" : "violet"}>
        <p role="timer" aria-label={`${Math.ceil(left / 60_000)} minutes left`} className="num text-6xl font-semibold tracking-[-0.04em]">{formatCountdown(left)}</p>
        <p className="mt-1 text-sm text-ink-3">of {formatMinutes(timer.planned_minutes)}</p>
      </Dial>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="primary" size="lg" icon={running ? Pause : Play} onClick={running ? pause : resume}>{running ? "Pause" : "Resume"}</Button>
        {task && !task.completed_at && !isBreak && <Button size="lg" icon={Check} onClick={() => void finishFocus({ taskDone: true })}>Task done</Button>}
        <Button size="lg" variant="ghost" icon={isBreak ? X : Square} onClick={() => void finishFocus()}>{isBreak ? "Skip break" : "End"}</Button>
      </div>
    </div>
  );
}

function Setup() {
  const params = useSearchParams();
  const now = useNow();
  const prefs = usePrefs();
  const ranked = useRanked(now);
  const last = useFocus((s) => s.last);
  const open = ranked.filter((s) => !s.blockedBy.length);
  const [chosen, setChosen] = useState<string | null>(null);
  const linked = params.get("task");
  const task = chosen ?? (linked && ranked.some((s) => s.task.id === linked) ? linked : (open[0]?.task.id ?? ""));
  const [preset, setPreset] = useState<string>(String(prefs.focus_minutes));
  const [custom, setCustom] = useState("45");
  const presets = [...new Set([15, 25, 50, prefs.focus_minutes])].sort((a, b) => a - b).map(String);
  const minutes = preset === "custom" ? Math.min(180, Math.max(1, Math.round(Number(custom)) || prefs.focus_minutes)) : Number(preset);

  return (
    <div className="grid w-full max-w-sm gap-6">
      {last && (
        <div className="rise rounded-xl bg-good-soft p-4 text-center" role="status">
          <p className="font-semibold text-good">{formatMinutes(last.minutes)} of focus recorded</p>
          <Button className="mt-3" icon={Coffee} onClick={() => beginBreak(prefs.break_minutes)}>Take a {prefs.break_minutes} minute break</Button>
        </div>
      )}
      <p className="num text-center text-7xl font-semibold tracking-[-0.05em]" aria-hidden>{formatCountdown(minutes * 60_000)}</p>
      <Field label="Task">{(p) => (
        <select {...p} className="field" value={task} onChange={(e) => setChosen(e.target.value)}>
          {open.slice(0, 50).map((s) => <option key={s.task.id} value={s.task.id}>{s.task.title}</option>)}
          <option value="">No particular task</option>
        </select>
      )}</Field>
      <div className="grid gap-2">
        <Segmented label="Session length" value={preset} onChange={setPreset} options={[...presets.map((m) => ({ value: m, label: `${m} min` })), { value: "custom", label: "Custom" }]} />
        {preset === "custom" && <Field label="Minutes">{(p) => <input {...p} type="number" min={1} max={180} className="field num" value={custom} onChange={(e) => setCustom(e.target.value)} />}</Field>}
      </div>
      <Button variant="primary" size="lg" icon={Play} onClick={() => beginFocus(task || null, minutes)}>Start {minutes} minutes</Button>
    </div>
  );
}

function History() {
  const now = useNow();
  const { timezone: tz } = usePrefs();
  const sessions = useData((d) => d.focus_sessions);
  const tasks = useData((d) => d.tasks);
  const recent = useMemo(() => [...sessions].sort((a, b) => b.ended_at.localeCompare(a.ended_at)).slice(0, 8), [sessions]);
  const today = sessions.filter((s) => dayKey(s.ended_at, tz) === dayKey(now, tz));
  const minutes = Math.round(today.reduce((n, s) => n + s.actual_seconds / 60, 0));
  return (
    <Card>
      <CardTitle hint={`${formatMinutes(minutes)} today`}>Recent sessions</CardTitle>
      {recent.length === 0 ? <p className="text-sm text-ink-3">Your sessions will be listed here.</p> : (
        <ul className="divide-y divide-line">
          {recent.map((s) => (
            <li key={s.id} className="flex items-start justify-between gap-3 py-2.5">
              <div className="min-w-0"><p className="truncate font-medium">{tasks.find((t) => t.id === s.task_id)?.title ?? "Open focus"}</p><p className="text-[0.8125rem] text-ink-3 first-letter:uppercase">{relativeDay(s.ended_at, now, tz)}, {formatClock(s.started_at, tz)}</p></div>
              <div className="grid justify-items-end gap-1"><span className="num text-sm">{formatMinutes(Math.max(1, Math.round(s.actual_seconds / 60)))}</span>{s.status === "abandoned" && <Badge>Ended early</Badge>}</div>
            </li>
          ))}
        </ul>
      )}
      {minutes >= 240 && <p className="mt-4 rounded-xl bg-blue-soft p-3 text-sm text-blue-ink">That&apos;s four hours of focus today. Rest is part of the work, and extra sessions earn no more XP.</p>}
    </Card>
  );
}
