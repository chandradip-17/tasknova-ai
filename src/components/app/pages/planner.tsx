"use client";

import { ArrowDown, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, Coffee, Download, LifeBuoy, Play, Plus, Sparkles, Trash2, TriangleAlert, Users } from "lucide-react";
import { useMemo, useState } from "react";
import type { DayResponse } from "@/app/api/ai/day/route";
import { toast } from "@/client/toast";
import { openTask } from "@/client/ui-state";
import { announceUnlocks, askAi, messageOf, run, useData, useNow, usePrefs } from "@/client/workspace";
import { findConflicts, freeSlots, minutesOf, planDay, slotMinutes } from "@/core/engine/planner";
import { activeEnergy } from "@/core/engine/priority";
import { analyseRescue } from "@/core/engine/rescue";
import { toIcs } from "@/core/ics";
import { fromLocalInput } from "@/core/quick-parse";
import { addDays, dayKey, formatClock, formatDay, formatMinutes, MINUTE, weekdayOf } from "@/core/time";
import { Badge, Button, Card, CardTitle, EmptyState, Field, IconButton, Modal, PageHeader } from "../../ui/primitives";
import { useDayItems, type LineItem } from "../day-line";
import { useStartFocus } from "../task-bits";

export function downloadIcs(name: string, content: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "text/calendar" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function PlannerPage() {
  const now = useNow();
  const prefs = usePrefs();
  const tz = prefs.timezone;
  const today = dayKey(now, tz);
  const [offset, setOffset] = useState(0);
  const day = addDays(today, offset);
  const items = useDayItems(day);
  const events = useData((d) => d.calendar_events);
  const [adding, setAdding] = useState(false);
  const conflicts = findConflicts(items);
  const free = slotMinutes(freeSlots({ day, now, prefs, events }));
  const planned = items.filter((i) => i.kind === "task").reduce((n, i) => n + minutesOf(i), 0);
  const blocks = items.filter((i) => i.kind !== "event");

  return (
    <>
      <PageHeader
        title="Day planner" description="Tasks go into your free time, with breaks, and never past your working hours."
        actions={<>
          <div className="flex items-center rounded-[0.625rem] border border-line bg-raised">
            <IconButton label="Previous day" icon={ChevronLeft} onClick={() => setOffset(offset - 1)} />
            <button type="button" className="num min-w-32 px-1 text-center text-sm font-medium" onClick={() => setOffset(0)} title="Back to today">{offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : formatDay(day)}</button>
            <IconButton label="Next day" icon={ChevronRight} onClick={() => setOffset(offset + 1)} />
          </div>
          <Button icon={Plus} onClick={() => setAdding(true)}>Add event</Button>
        </>}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <Card className="order-2 self-start lg:order-1">
          <CardTitle hint={`${formatMinutes(planned)} planned, ${formatMinutes(free)} of working time ${offset === 0 ? "left" : "free"}`} aside={blocks.length > 0 && (
            <div className="flex gap-1">
              <IconButton label="Export this day to your calendar" icon={Download} onClick={() => downloadIcs(`tasknova-${day}.ics`, toIcs(blocks.map((b) => ({ ...b, kind: b.kind as "task" | "break" })), [], now))} />
              <IconButton label="Clear planned blocks" icon={Trash2} onClick={() => void run("deleteBlocks", { ids: blocks.map((b) => b.id) })} />
            </div>
          )}>{formatDay(day, { weekday: "long", month: "long", day: "numeric" })}</CardTitle>
          {conflicts.length > 0 && <p role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-warn-soft p-3 text-sm text-warn"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{conflicts[0]!.a.title} overlaps {conflicts[0]!.b.title} at {formatClock(conflicts[0]!.starts_at, tz)}{conflicts.length > 1 ? `, and ${conflicts.length - 1} more` : ""}.</p>}
          {items.length ? <Timeline items={items} now={now} conflicted={new Set(conflicts.flatMap((c) => [c.a.id, c.b.id]))} /> : <EmptyState icon={CalendarDays} title="Nothing scheduled">{prefs.working_days.includes(weekdayOf(day)) ? "Build a plan and review it before it goes on your calendar." : "This is one of your days off. You can still plan it if you want to."}</EmptyState>}
        </Card>
        <div className="order-1 grid content-start gap-5 lg:order-2">
          <Builder key={day} day={day} now={now} />
          <Rescue now={now} />
        </div>
      </div>
      <EventModal key={`${day}-${adding}`} open={adding} onClose={() => setAdding(false)} day={day} />
    </>
  );
}

function Timeline({ items, now, conflicted }: { items: LineItem[]; now: Date; conflicted: Set<string> }) {
  const { timezone: tz } = usePrefs();
  const startFocus = useStartFocus();
  const shift = (i: LineItem, minutes: number) => run("moveBlock", { id: i.id, starts_at: new Date(Date.parse(i.starts_at) + minutes * MINUTE).toISOString(), ends_at: new Date(Date.parse(i.ends_at) + minutes * MINUTE).toISOString() });
  return (
    <ol className="relative grid gap-1.5">
      {items.map((i) => {
        const minutes = minutesOf(i);
        const live = Date.parse(i.starts_at) <= now.getTime() && Date.parse(i.ends_at) > now.getTime();
        const past = Date.parse(i.ends_at) <= now.getTime();
        return (
          <li key={i.id} className={`grid grid-cols-[3.25rem_minmax(0,1fr)] gap-3 ${past ? "opacity-60" : ""}`}>
            <time className={`num pt-2.5 text-right text-[0.8125rem] ${live ? "font-semibold text-violet-ink" : "text-ink-3"}`} dateTime={i.starts_at}>{formatClock(i.starts_at, tz)}</time>
            {i.kind === "break" ? (
              <div className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-ink-3"><Coffee className="size-4" aria-hidden />Break, {formatMinutes(minutes)}</div>
            ) : (
              <div className={`group flex items-center gap-2 rounded-xl py-1.5 pl-3 pr-1.5 ${i.kind === "event" ? "border border-line-strong" : i.done ? "bg-good-soft" : "bg-blue-soft"} ${live ? "ring-2 ring-violet" : ""}`} style={{ minHeight: Math.min(112, 44 + Math.max(0, minutes - 30) * 0.7) }}>
                {i.kind === "event" && <Users className="size-4 shrink-0 text-ink-3" aria-label="Event" />}
                <div className="min-w-0 flex-1">
                  {i.task_id ? <button type="button" onClick={() => openTask(i.task_id!)} className={`block max-w-full truncate text-left font-medium hover:underline ${i.done ? "line-through" : ""}`}>{i.title}</button> : <p className="truncate font-medium">{i.title}</p>}
                  <p className="num text-[0.8125rem] text-ink-3">{formatClock(i.starts_at, tz)} to {formatClock(i.ends_at, tz)}{conflicted.has(i.id) ? ", overlaps another item" : ""}</p>
                </div>
                <div className="flex opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
                  {i.kind === "task" && !past && <><IconButton className="!size-8 max-sm:hidden" label={`Move ${i.title} 15 minutes earlier`} icon={ArrowUp} onClick={() => void shift(i, -15)} /><IconButton className="!size-8 max-sm:hidden" label={`Move ${i.title} 15 minutes later`} icon={ArrowDown} onClick={() => void shift(i, 15)} />{!i.done && <IconButton className="!size-8" label={`Focus on ${i.title}`} icon={Play} onClick={() => startFocus(i.task_id!)} />}</>}
                  <IconButton className="!size-8" label={`Remove ${i.title}`} icon={Trash2} onClick={() => void (i.kind === "event" ? run("deleteEvent", { id: i.id }) : run("deleteBlocks", { ids: [i.id] }))} />
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const BUDGETS = [["", "All free time"], ["60", "1 hour"], ["120", "2 hours"], ["180", "3 hours"], ["240", "4 hours"], ["360", "6 hours"]] as const;

function Builder({ day, now }: { day: string; now: Date }) {
  const prefs = usePrefs();
  const tasks = useData((d) => d.tasks);
  const dependencies = useData((d) => d.task_dependencies);
  const events = useData((d) => d.calendar_events);
  const [minutes, setMinutes] = useState("");
  const [draft, setDraft] = useState<DayResponse | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState<"think" | "save" | null>(null);
  const budget = minutes ? Number(minutes) : null;

  // The preview uses the same function the server will run, so what you approve is what you get.
  const preview = useMemo(() => {
    if (!draft) return null;
    const only = skipped.length ? tasks.filter((t) => t.status !== "completed" && t.status !== "archived" && t.status !== "backlog" && !skipped.includes(t.id)).map((t) => t.id) : undefined;
    return { only, plan: planDay({ day, now, prefs, tasks, dependencies, events, energy: activeEnergy(prefs, now), order: draft.order, only, minutesAvailable: budget ?? undefined }) };
  }, [draft, skipped, day, now, prefs, tasks, dependencies, events, budget]);

  async function think() {
    setBusy("think");
    setSkipped([]);
    try {
      setDraft(await askAi<DayResponse>("day", { day, minutes: budget }));
    } catch (e) {
      toast.error(messageOf(e));
    }
    setBusy(null);
  }
  async function accept() {
    setBusy("save");
    const saved = await run("planDay", { day, minutes: budget, order: draft!.order.slice(0, 200), only: preview?.only });
    setBusy(null);
    if (!saved) return;
    setDraft(null);
    toast.success(`${formatMinutes(saved.scheduled)} scheduled.`);
    announceUnlocks(saved.unlocked);
  }

  return (
    <Card>
      <CardTitle hint="NOVA picks the order. The planner fits it into your day.">Build a plan</CardTitle>
      <Field label="Time you have">{(p) => <select {...p} className="field" value={minutes} onChange={(e) => setMinutes(e.target.value)}>{BUDGETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
      <Button variant={preview ? "secondary" : "primary"} icon={Sparkles} loading={busy === "think"} onClick={think} className="mt-3 w-full">{preview ? "Suggest again" : "Suggest a plan"}</Button>
      {preview && (
        <div className="rise mt-5 border-t border-line pt-4" aria-live="polite">
          <p className="text-sm text-ink-2">{draft!.rationale}</p>
          {preview.plan.blocks.length === 0 ? <p className="mt-3 text-sm text-warn">There&apos;s no free working time left on this day. Try tomorrow.</p> : (
            <>
              <ol className="mt-3 grid gap-1">
                {preview.plan.blocks.map((b) => (
                  <li key={b.starts_at} className="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-2 text-sm">
                    <span className="num text-ink-3">{formatClock(b.starts_at, prefs.timezone)}–{formatClock(b.ends_at, prefs.timezone)}</span>
                    <span className={b.kind === "break" ? "text-ink-3" : "font-medium leading-snug wrap-anywhere"}>{b.title}</span>
                    {b.task_id ? <button type="button" className="rounded-md px-1.5 py-1 text-[0.8125rem] text-ink-3 hover:bg-hover hover:text-ink" aria-label={`Leave out ${b.title}`} onClick={() => setSkipped([...skipped, b.task_id!])}>Skip</button> : <span />}
                  </li>
                ))}
              </ol>
              <div className="mt-3 flex flex-wrap gap-1.5"><Badge tone="blue">{formatMinutes(preview.plan.scheduledMinutes)} of work</Badge>{preview.plan.breakMinutes > 0 && <Badge>{formatMinutes(preview.plan.breakMinutes)} of breaks</Badge>}{preview.plan.leftOut.length > 0 && <Badge>{preview.plan.leftOut.length} left for later</Badge>}</div>
              <Button variant="primary" className="mt-4 w-full" loading={busy === "save"} onClick={accept}>Use this plan</Button>
              <p className="mt-2 text-[0.8125rem] text-ink-3">Replaces blocks that haven&apos;t started yet on this day.</p>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function Rescue({ now }: { now: Date }) {
  const prefs = usePrefs();
  const tasks = useData((d) => d.tasks);
  const dependencies = useData((d) => d.task_dependencies);
  const events = useData((d) => d.calendar_events);
  const report = useMemo(() => analyseRescue({ now, prefs, tasks, dependencies, events }), [now, prefs, tasks, dependencies, events]);
  const [off, setOff] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const chosen = report.proposals.filter((p) => !off.includes(p.task_id));
  const load = report.capacity ? Math.round((report.demand / report.capacity) * 100) : 0;
  const date = (iso: string) => formatDay(dayKey(iso, prefs.timezone));

  return (
    <Card id="rescue" className="scroll-mt-20">
      <CardTitle hint="Checks whether the next two weeks of deadlines fit the time you have.">Task Rescue</CardTitle>
      <p className="text-sm text-ink-2">{formatMinutes(report.demand)} of work is due, against about {formatMinutes(report.capacity)} of realistic time ({load}%).</p>
      {report.proposals.length === 0 ? <p className="mt-3 flex items-center gap-2 text-sm text-good"><LifeBuoy className="size-4" aria-hidden />Every deadline fits. Nothing to rescue.</p> : (
        <>
          <ul className="mt-4 grid gap-3">
            {report.proposals.map((p) => (
              <li key={p.task_id}>
                <label className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1 size-4 accent-[var(--violet)]" checked={!off.includes(p.task_id)} onChange={() => setOff(off.includes(p.task_id) ? off.filter((x) => x !== p.task_id) : [...off, p.task_id])} />
                  <span className="min-w-0 wrap-anywhere"><span className="block font-medium leading-snug">{p.title}</span><span className="num block text-sm text-ink-2"><s className="text-ink-3">{date(p.from)}</s> to <strong className="font-semibold text-ink">{date(p.to)}</strong></span><span className="block text-[0.8125rem] text-ink-3">{p.reason}</span></span>
                </label>
              </li>
            ))}
          </ul>
          <Button className="mt-4 w-full" disabled={!chosen.length} loading={busy} onClick={async () => {
            setBusy(true);
            const ok = await run("applyRescue", { moves: chosen.map((p) => ({ task_id: p.task_id, to: p.to })) });
            setBusy(false);
            if (ok !== undefined) toast.success(`${chosen.length} ${chosen.length === 1 ? "deadline" : "deadlines"} moved.`);
          }}>Move {chosen.length} {chosen.length === 1 ? "deadline" : "deadlines"}</Button>
        </>
      )}
    </Card>
  );
}

export function EventModal({ open, onClose, day }: { open: boolean; onClose: () => void; day: string }) {
  const { timezone } = usePrefs();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(day);
  const [from, setFrom] = useState("14:00");
  const [to, setTo] = useState("15:00");
  const [error, setError] = useState<string | null>(null);
  async function save() {
    if (!title.trim()) return setError("Give the event a name.");
    const starts_at = fromLocalInput(`${date}T${from}`, timezone);
    const ends_at = fromLocalInput(`${date}T${to}`, timezone);
    if (!starts_at || !ends_at || ends_at <= starts_at) return setError("The end has to be after the start.");
    if ((await run("addEvent", { title, starts_at, ends_at })) !== undefined) onClose();
  }
  return (
    <Modal open={open} onClose={onClose} title="Add an event">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Name" error={error} hint="The planner works around events.">{(p) => <input {...p} autoFocus className="field" value={title} maxLength={300} onChange={(e) => { setTitle(e.target.value); setError(null); }} />}</Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Date" className="col-span-2 sm:col-span-1">{(p) => <input {...p} type="date" required className="field" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label="From">{(p) => <input {...p} type="time" required className="field" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
          <Field label="To">{(p) => <input {...p} type="time" required className="field" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
        </div>
        <Button type="submit" variant="primary" className="justify-self-end">Add event</Button>
      </form>
    </Modal>
  );
}
