"use client";

import clsx from "clsx";
import { useMemo } from "react";
import { openTask } from "@/client/ui-state";
import { useData, usePrefs } from "@/client/workspace";
import { atMinute, clockFromMinutes, dayKey, formatClock, minuteOfDay } from "@/core/time";

/**
 * The working day drawn as one line: meetings, planned work, free time and where
 * you are in it. TASKNOVA's signature view, used on Today and on the landing page.
 */
export interface LineItem { id: string; kind: "task" | "break" | "event"; title: string; starts_at: string; ends_at: string; done?: boolean; task_id?: string | null }

export function useDayItems(day: string): LineItem[] {
  const { timezone } = usePrefs();
  const blocks = useData((d) => d.schedule_blocks);
  const events = useData((d) => d.calendar_events);
  const tasks = useData((d) => d.tasks);
  return useMemo(() => [
    ...blocks.filter((b) => dayKey(b.starts_at, timezone) === day).map((b) => ({ ...b, done: !!tasks.find((t) => t.id === b.task_id)?.completed_at })),
    ...events.filter((e) => dayKey(e.starts_at, timezone) === day).map((e) => ({ id: e.id, kind: "event" as const, title: e.title, starts_at: e.starts_at, ends_at: e.ends_at })),
  ].sort((a, b) => a.starts_at.localeCompare(b.starts_at)), [blocks, events, tasks, day, timezone]);
}

export function DayLine({ day, now, items, startMin, endMin, timezone, interactive = true }: { day: string; now: Date; items: LineItem[]; startMin: number; endMin: number; timezone: string; interactive?: boolean }) {
  const from = atMinute(day, startMin, timezone).getTime();
  const to = atMinute(day, endMin, timezone).getTime();
  const at = (t: number) => Math.min(100, Math.max(0, ((t - from) / (to - from)) * 100));
  const nowAt = dayKey(now, timezone) === day ? at(now.getTime()) : null;
  const step = endMin - startMin > 600 ? 180 : 120;
  const ticks = Array.from({ length: Math.ceil((endMin - startMin) / step) }, (_, i) => startMin + i * step);
  const current = items.find((i) => i.kind !== "break" && Date.parse(i.starts_at) <= now.getTime() && Date.parse(i.ends_at) > now.getTime());
  const next = items.find((i) => i.kind !== "break" && Date.parse(i.starts_at) > now.getTime());

  return (
    <div>
      <div className="relative h-14" role="list" aria-label="Today's schedule">
        <div className="absolute inset-x-0 top-1/2 h-10 -translate-y-1/2 rounded-xl bg-sunken" />
        {nowAt !== null && nowAt > 0 && <div className="absolute left-0 top-1/2 h-10 -translate-y-1/2 rounded-l-xl bg-hover" style={{ width: `${nowAt}%` }} />}
        {items.map((i) => {
          const left = at(Date.parse(i.starts_at));
          const width = at(Date.parse(i.ends_at)) - left;
          if (width <= 0) return null;
          const label = `${formatClock(i.starts_at, timezone)} to ${formatClock(i.ends_at, timezone)}, ${i.title}`;
          const look = clsx("absolute top-1/2 h-10 -translate-y-1/2 overflow-hidden rounded-lg text-left text-xs font-medium leading-10",
            i.kind === "task" && (i.done ? "bg-good-soft text-good" : "bg-block text-white"), i.kind === "event" && "border border-line-strong bg-raised text-ink-2", i.kind === "break" && "bg-blue-soft");
          const style = { left: `calc(${left}% + 1px)`, width: `calc(${width}% - 2px)` };
          const text = width > 9 && i.kind !== "break" ? <span className="block truncate px-2">{i.title}</span> : null;
          return (
            <div role="listitem" key={i.id}>
              {interactive && i.task_id ? <button type="button" title={label} aria-label={label} className={look} style={style} onClick={() => openTask(i.task_id!)}>{text}</button> : <div title={label} className={look} style={style}><span className="sr-only">{label}</span><span aria-hidden>{text}</span></div>}
            </div>
          );
        })}
        {nowAt !== null && nowAt > 0 && nowAt < 100 && (
          <div className="pointer-events-none absolute inset-y-0 w-0.5 rounded-full bg-violet" style={{ left: `${nowAt}%` }}><span className="absolute -left-[3px] -top-0.5 size-2 rounded-full bg-violet" /></div>
        )}
      </div>
      <div className="num relative mt-1 h-4 text-xs text-ink-3" aria-hidden>
        {ticks.map((m) => <span key={m} className="absolute" style={{ left: `${((m - startMin) / (endMin - startMin)) * 100}%` }}>{clockFromMinutes(m)}</span>)}
      </div>
      {interactive && (
        <p className="mt-2 text-sm text-ink-2 wrap-anywhere">
          {current ? <>Now: <span className="font-medium text-ink">{current.title}</span> until {formatClock(current.ends_at, timezone)}.</> : next ? <>Next: <span className="font-medium text-ink">{next.title}</span> at {formatClock(next.starts_at, timezone)}.</> : minuteOfDay(now, timezone) >= endMin ? "Your working day is over." : "Nothing else is scheduled today."}
        </p>
      )}
    </div>
  );
}
