"use client";

import clsx from "clsx";
import { CalendarPlus, ChevronLeft, ChevronRight, Download, ListPlus, Trash2, Upload, Users } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "@/client/toast";
import { openQuickAdd, openTask } from "@/client/ui-state";
import { run, useData, useNow, usePrefs } from "@/client/workspace";
import { parseIcs, toIcs } from "@/core/ics";
import { fromLocalInput } from "@/core/quick-parse";
import { addDays, atMinute, dayKey, formatClock, formatDay, isValidTimeZone, range, weekStart } from "@/core/time";
import type { CalendarEvent, ScheduleBlock, Task } from "@/core/types";
import { Button, Card, IconButton, PageHeader, Segmented } from "../../ui/primitives";
import { PriorityMark } from "../task-bits";
import { downloadIcs, EventModal } from "./planner";

interface Day { tasks: Task[]; events: CalendarEvent[]; blocks: ScheduleBlock[] }

export function CalendarPage() {
  const now = useNow();
  const { timezone: tz } = usePrefs();
  const today = dayKey(now, tz);
  const [view, setView] = useState<"month" | "week">("month");
  const [selected, setSelected] = useState(today);
  const [adding, setAdding] = useState(false);
  const tasks = useData((d) => d.tasks);
  const events = useData((d) => d.calendar_events);
  const blocks = useData((d) => d.schedule_blocks);

  const byDay = useMemo(() => {
    const map = new Map<string, Day>();
    const at = (d: string) => map.get(d) ?? map.set(d, { tasks: [], events: [], blocks: [] }).get(d)!;
    for (const t of tasks) if (t.due_at && t.status !== "archived") at(dayKey(t.due_at, tz)).tasks.push(t);
    for (const e of events) at(dayKey(e.starts_at, tz)).events.push(e);
    for (const b of blocks) if (b.kind === "task") at(dayKey(b.starts_at, tz)).blocks.push(b);
    for (const d of map.values()) { d.events.sort((a, b) => a.starts_at.localeCompare(b.starts_at)); d.blocks.sort((a, b) => a.starts_at.localeCompare(b.starts_at)); d.tasks.sort((a, b) => a.due_at!.localeCompare(b.due_at!)); }
    return map;
  }, [tasks, events, blocks, tz]);

  const month = selected.slice(0, 7);
  const first = weekStart(`${month}-01`);
  const days = view === "month" ? range(first, addDays(first, 35).startsWith(month) ? 42 : 35) : range(weekStart(selected), 7);
  const shift = (n: number) => {
    if (view === "week") return setSelected(addDays(selected, n * 7));
    const [y, m] = month.split("-").map(Number) as [number, number];
    setSelected(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10));
  };
  const title = view === "month" ? formatDay(`${month}-01`, { month: "long", year: "numeric" }) : `${formatDay(days[0]!, { month: "short", day: "numeric" })} to ${formatDay(days[6]!, { month: "short", day: "numeric" })}`;

  return (
    <>
      <PageHeader title="Calendar" description="Deadlines, events and planned work together." actions={<Exchange now={now} />} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <IconButton label={`Previous ${view}`} icon={ChevronLeft} onClick={() => shift(-1)} />
        <h2 className="min-w-40 text-center text-lg font-semibold" aria-live="polite">{title}</h2>
        <IconButton label={`Next ${view}`} icon={ChevronRight} onClick={() => shift(1)} />
        <Button size="sm" onClick={() => setSelected(today)} disabled={selected === today}>Today</Button>
        <Segmented className="ml-auto" label="Calendar view" value={view} onChange={setView} options={[{ value: "month", label: "Month" }, { value: "week", label: "Week" }]} />
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-line text-center text-[0.8125rem] text-ink-3" aria-hidden>{days.slice(0, 7).map((d) => <span key={d} className="py-2">{formatDay(d, { weekday: "short" })}</span>)}</div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const day = byDay.get(d);
              const rows = [...(day?.events ?? []).map((e) => ({ id: e.id, kind: "event", title: e.title })), ...(day?.tasks ?? []).map((t) => ({ id: t.id, kind: t.completed_at ? "done" : "task", title: t.title })), ...(view === "week" ? (day?.blocks ?? []).map((b) => ({ id: b.id, kind: "block", title: b.title })) : [])];
              const max = view === "month" ? 3 : 14;
              return (
                <button key={d} type="button" onClick={() => setSelected(d)} aria-pressed={d === selected}
                  className={clsx("-mb-px -mr-px flex flex-col gap-1 border-b border-r border-line p-1 text-left transition-colors hover:bg-hover sm:p-1.5", view === "month" ? "min-h-16 sm:min-h-28" : "min-h-72", d === selected && "bg-violet-soft", view === "month" && !d.startsWith(month) && "text-ink-3")}>
                  <span className="sr-only">{`${formatDay(d, { weekday: "long", month: "long", day: "numeric" })}, ${day?.tasks.length ?? 0} deadlines, ${day?.events.length ?? 0} events`}</span>
                  <span aria-hidden className={clsx("num grid size-6 place-items-center self-start rounded-full text-[0.8125rem]", d === today && "bg-primary font-semibold text-on-primary")}>{Number(d.slice(8))}</span>
                  {rows.slice(0, max).map((r) => <span key={r.id} aria-hidden className={clsx("hidden w-full truncate rounded px-1.5 py-0.5 text-xs sm:block", r.kind === "event" && "border border-line-strong text-ink-2", r.kind === "task" && "bg-violet-soft text-violet-ink", r.kind === "block" && "bg-blue-soft text-blue-ink", r.kind === "done" && "text-ink-3 line-through")}>{r.title}</span>)}
                  {rows.length > max && <span aria-hidden className="hidden px-1.5 text-xs text-ink-3 sm:block">{rows.length - max} more</span>}
                  {rows.length > 0 && <span aria-hidden className="flex flex-wrap gap-0.5 px-1 sm:hidden">{rows.slice(0, 4).map((r) => <span key={r.id} className={clsx("size-1.5 rounded-full", r.kind === "event" ? "bg-ink-3" : r.kind === "block" ? "bg-blue" : r.kind === "done" ? "bg-line-strong" : "bg-violet")} />)}</span>}
                </button>
              );
            })}
          </div>
        </div>
        <DayPanel day={selected} data={byDay.get(selected)} onAdd={() => setAdding(true)} />
      </div>
      <EventModal key={`${selected}-${adding}`} open={adding} onClose={() => setAdding(false)} day={selected} />
    </>
  );
}

function DayPanel({ day, data, onAdd }: { day: string; data?: Day; onAdd: () => void }) {
  const { timezone: tz, work_end_min } = usePrefs();
  const empty = !data || !(data.tasks.length + data.events.length + data.blocks.length);
  const row = "wrap-anywhere flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-hover";
  return (
    <Card className="self-start !p-4">
      <h2 className="mb-3 px-2 font-semibold">{formatDay(day, { weekday: "long", month: "long", day: "numeric" })}</h2>
      {empty && <p className="mb-3 px-2 text-sm text-ink-3">Nothing on this day.</p>}
      {!!data?.events.length && <section className="mb-3"><h3 className="px-2 text-[0.8125rem] font-normal text-ink-3">Events</h3>{data.events.map((e) => <div key={e.id} className={row}><Users className="mt-1 size-4 shrink-0 text-ink-3" aria-hidden /><span className="min-w-0 flex-1"><span className="block leading-snug">{e.title}</span><span className="num text-[0.8125rem] text-ink-3">{formatClock(e.starts_at, tz)} to {formatClock(e.ends_at, tz)}</span></span><IconButton label={`Delete ${e.title}`} icon={Trash2} className="!size-8" onClick={() => void run("deleteEvent", { id: e.id })} /></div>)}</section>}
      {!!data?.tasks.length && <section className="mb-3"><h3 className="px-2 text-[0.8125rem] font-normal text-ink-3">Due</h3>{data.tasks.map((t) => <button key={t.id} type="button" className={row} onClick={() => openTask(t.id)}><PriorityMark priority={t.priority} /><span className={clsx("min-w-0 flex-1 leading-snug", t.completed_at && "text-ink-3 line-through")}>{t.title}</span><span className="num text-[0.8125rem] text-ink-3">{formatClock(t.due_at!, tz)}</span></button>)}</section>}
      {!!data?.blocks.length && <section className="mb-3"><h3 className="px-2 text-[0.8125rem] font-normal text-ink-3">Planned</h3>{data.blocks.map((b) => <button key={b.id} type="button" className={row} onClick={() => b.task_id && openTask(b.task_id)}><span className="num shrink-0 text-[0.8125rem] leading-6 text-blue-ink">{formatClock(b.starts_at, tz)}</span><span className="min-w-0 leading-snug">{b.title}</span></button>)}</section>}
      <div className="flex flex-wrap gap-2 border-t border-line px-2 pt-3"><Button size="sm" icon={ListPlus} onClick={() => openQuickAdd({ due_at: atMinute(day, Math.min(1439, work_end_min), tz).toISOString() })}>Task</Button><Button size="sm" icon={CalendarPlus} onClick={onAdd}>Event</Button></div>
    </Card>
  );
}

/** .ics in and out: works with Google, Apple and Outlook without connecting an account. */
function Exchange({ now }: { now: Date }) {
  const { timezone } = usePrefs();
  const tasks = useData((d) => d.tasks);
  const blocks = useData((d) => d.schedule_blocks);
  const input = useRef<HTMLInputElement>(null);
  async function load(file: File) {
    if (file.size > 2_000_000) return toast.error("That file is over 2 MB. Export a shorter date range.");
    const { events, skipped } = parseIcs(await file.text(), (local, zone) => new Date(fromLocalInput(local.slice(0, 16), zone && isValidTimeZone(zone) ? zone : timezone) ?? NaN));
    if (!events.length) return toast.error(skipped ? "Only all-day or repeating events were found, and those can't be imported yet." : "No events were found in that file.");
    const saved = await run("importEvents", { events: events.slice(0, 500).map((e) => ({ ...e, external_id: e.external_id! })) });
    if (!saved) return;
    const notes = [saved.duplicates && `${saved.duplicates} already here`, skipped && `${skipped} all-day or repeating skipped`, events.length > 500 && `${events.length - 500} over the limit`].filter(Boolean).join(", ");
    toast.success(`${saved.imported} ${saved.imported === 1 ? "event" : "events"} imported.${notes ? ` ${notes}.` : ""}`);
  }
  return (
    <>
      <input ref={input} type="file" accept=".ics,text/calendar" className="sr-only" aria-label="Calendar file" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void load(f); }} />
      <Button icon={Upload} onClick={() => input.current?.click()}>Import .ics</Button>
      <Button icon={Download} onClick={() => downloadIcs("tasknova.ics", toIcs(blocks.filter((b) => b.ends_at > now.toISOString()), tasks.filter((t) => t.due_at && !t.completed_at && t.status !== "archived"), now))}>Export</Button>
    </>
  );
}
