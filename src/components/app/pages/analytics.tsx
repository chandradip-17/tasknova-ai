"use client";

import { BarChart3, ChartNoAxesColumn, CircleAlert, Lightbulb, Table2, TrendingUp } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useState, type ReactNode } from "react";
import { useData, useNow, usePrefs } from "@/client/workspace";
import { analyse, type Analytics, type Insight } from "@/core/engine/analytics";
import { formatDay, formatMinutes } from "@/core/time";
import { Card, CardTitle, EmptyState, LinkButton, PageHeader, Progress, Segmented, Skeleton } from "../../ui/primitives";

const loading = () => <Skeleton className="h-56 !rounded-xl" />;
const CompletedChart = dynamic(() => import("../charts").then((m) => m.CompletedChart), { ssr: false, loading });
const FocusChart = dynamic(() => import("../charts").then((m) => m.FocusChart), { ssr: false, loading });
const WeeksChart = dynamic(() => import("../charts").then((m) => m.WeeksChart), { ssr: false, loading });
const HoursChart = dynamic(() => import("../charts").then((m) => m.HoursChart), { ssr: false, loading });

export function AnalyticsPage() {
  const now = useNow();
  const { timezone: tz, working_days } = usePrefs();
  const tasks = useData((d) => d.tasks);
  const focus_sessions = useData((d) => d.focus_sessions);
  const a = useMemo(() => analyse({ tasks, focus_sessions, now, tz, workingDays: working_days }), [tasks, focus_sessions, now, tz, working_days]);
  const [view, setView] = useState<"charts" | "tables">("charts");

  if (!a.completed && !a.focusSessions) return (
    <><PageHeader title="Insights" /><div className="card"><EmptyState icon={BarChart3} title="Nothing to measure yet" action={<LinkButton href="/app/tasks" variant="primary">Go to your tasks</LinkButton>}>Finish a task or a focus session and your numbers start here. Nothing on this page is ever estimated.</EmptyState></div></>
  );

  return (
    <>
      <PageHeader title="Insights" description="Every figure is counted from your own tasks and sessions." actions={<Segmented label="Show as" value={view} onChange={setView} options={[{ value: "charts", label: "Charts", icon: ChartNoAxesColumn }, { value: "tables", label: "Tables", icon: Table2 }]} />} />
      <Figures a={a} />
      {a.insights.length > 0 && <Card className="mb-5"><CardTitle>What stands out</CardTitle><ul className="grid gap-3">{a.insights.map((i) => <InsightRow key={i.id} insight={i} />)}</ul></Card>}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Tasks completed" hint="Last 30 days">{view === "charts" ? <CompletedChart data={a.days} /> : <DataTable head={["Day", "Completed"]} rows={active(a.days, "completed").map((d) => [formatDay(d.day), d.completed])} />}</Panel>
        <Panel title="Focus time" hint="Last 30 days">{view === "charts" ? <FocusChart data={a.days} /> : <DataTable head={["Day", "Focus"]} rows={active(a.days, "focusMinutes").map((d) => [formatDay(d.day), formatMinutes(d.focusMinutes)])} />}</Panel>
        <Panel title="Week by week" hint="Completed tasks beside deadlines that passed unmet">{view === "charts" ? <WeeksChart data={a.weeks} /> : <DataTable head={["Week of", "Completed", "Missed deadlines", "Focus"]} rows={[...a.weeks].reverse().map((w) => [formatDay(w.week, { month: "short", day: "numeric" }), w.completed, w.overdue, formatMinutes(w.focusMinutes)])} />}</Panel>
        <Panel title="When you finish things" hint="By hour of the day">{view === "charts" ? <HoursChart data={a.byHour} /> : <DataTable head={["Hour", "Completed"]} rows={a.byHour.flatMap((n, h) => (n ? [[`${h}:00`, n]] : []))} />}</Panel>
      </div>
      {a.byTag.length > 0 && (
        <Card className="mt-5"><CardTitle hint="Completed tasks by tag">Where the work went</CardTitle>
          <ul className="grid gap-3 sm:grid-cols-2 sm:gap-x-8">{a.byTag.map((t) => <li key={t.tag}><div className="mb-1 flex justify-between text-sm"><span>#{t.tag}</span><span className="num text-ink-3">{t.completed}</span></div><Progress value={(t.completed / a.byTag[0]!.completed) * 100} label={`${t.tag}: ${t.completed} completed`} /></li>)}</ul>
        </Card>
      )}
    </>
  );
}

const active = (days: Analytics["days"], k: "completed" | "focusMinutes") => [...days].reverse().filter((d) => d[k] > 0);

function Figures({ a }: { a: Analytics }) {
  const hours = a.avgCompletionHours;
  const change = a.weekChange;
  const figures: [string, string, string][] = [
    ["Completed", String(a.completed), change === null ? `${a.thisWeek.completed} this week` : `${a.thisWeek.completed} this week, ${change >= 0 ? "up" : "down"} ${Math.abs(change)}%`],
    ["Completion rate", a.completionRate === null ? "–" : `${a.completionRate}%`, `${a.pending} still open${a.overdue ? `, ${a.overdue} overdue` : ""}`],
    ["Focus time", formatMinutes(a.focusMinutes), `${a.focusSessions} full ${a.focusSessions === 1 ? "session" : "sessions"}`],
    ["Time to finish", hours === null ? "–" : hours < 48 ? `${hours}h` : `${Math.round((hours / 24) * 10) / 10} days`, "Average, from created to done"],
    ["On time", a.onTimeRate === null ? "–" : `${a.onTimeRate}%`, "Of finished tasks with a deadline"],
    ["Streak", `${a.streak.current} ${a.streak.current === 1 ? "day" : "days"}`, `Best so far: ${a.streak.best}`],
  ];
  return (
    <dl className="card mb-5 grid grid-cols-2 overflow-hidden sm:grid-cols-3 lg:grid-cols-6">
      {figures.map(([label, value, note]) => <div key={label} className="-mb-px -mr-px border-b border-r border-line p-4 sm:p-5"><dt className="text-sm text-ink-2">{label}</dt><dd className="mt-1 text-2xl font-semibold tracking-[-0.03em]">{value}<span className="mt-1 block text-[0.8125rem] font-normal tracking-normal text-ink-3">{note}</span></dd></div>)}
    </dl>
  );
}

function InsightRow({ insight }: { insight: Insight }) {
  const [Icon, color] = insight.tone === "good" ? [TrendingUp, "text-good"] : insight.tone === "attention" ? [CircleAlert, "text-warn"] : [Lightbulb, "text-ink-3"];
  return <li className="flex items-start gap-3"><Icon className={`mt-0.5 size-[1.125rem] shrink-0 ${color}`} aria-hidden /><p className="max-w-[75ch]">{insight.text}</p></li>;
}

const Panel = ({ title, hint, children }: { title: string; hint: string; children: ReactNode }) => <Card><CardTitle hint={hint}>{title}</CardTitle>{children}</Card>;

function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  if (!rows.length) return <p className="text-sm text-ink-3">No activity in this period.</p>;
  return (
    <div className="scroll-thin max-h-56 overflow-auto" tabIndex={0}>
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-raised"><tr>{head.map((h, i) => <th key={h} scope="col" className={`border-b border-line py-2 font-medium text-ink-2 ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r[0]} className="border-b border-line last:border-0">{r.map((c, i) => i ? <td key={i} className="num py-1.5 text-right">{c}</td> : <th key={i} scope="row" className="py-1.5 text-left font-normal">{c}</th>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
