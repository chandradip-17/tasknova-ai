"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Analytics } from "@/core/engine/analytics";
import { formatDay, formatMinutes } from "@/core/time";

/** One axis each, thin marks, a hairline grid. Exact values are in the tooltip and in the page's table view. */
const short = (d: string) => formatDay(d, { month: "short", day: "numeric" });
const axis = { tick: { fill: "var(--ink-3)", fontSize: 12 }, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--line)" />;
const tooltip = {
  contentStyle: { background: "var(--overlay)", border: "1px solid var(--line-strong)", borderRadius: 12, fontSize: 13, boxShadow: "var(--shadow-lg)" },
  labelStyle: { color: "var(--ink)", fontWeight: 600 }, itemStyle: { color: "var(--ink-2)", padding: 0 }, isAnimationActive: false,
} as const;

function Frame({ label, children }: { label: string; children: React.ReactElement }) {
  return <div role="img" aria-label={label} className="h-56"><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div>;
}

export function CompletedChart({ data }: { data: Analytics["days"] }) {
  return (
    <Frame label={`Tasks completed per day over 30 days, ${data.reduce((n, d) => n + d.completed, 0)} in total`}>
      <BarChart data={data} margin={{ left: -24, right: 4, top: 8 }} barCategoryGap="22%">
        {grid}<XAxis dataKey="day" tickFormatter={short} minTickGap={36} {...axis} /><YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltip} cursor={{ fill: "var(--hover)" }} labelFormatter={(d) => formatDay(String(d))} />
        <Bar dataKey="completed" name="Completed" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false} />
      </BarChart>
    </Frame>
  );
}

export function FocusChart({ data }: { data: Analytics["days"] }) {
  const most = Math.max(60, ...data.map((d) => d.focusMinutes));
  const step = most > 240 ? 120 : most > 90 ? 60 : 30;
  const ticks = Array.from({ length: Math.ceil(most / step) + 1 }, (_, i) => i * step);
  return (
    <Frame label={`Focus time per day over 30 days, ${formatMinutes(data.reduce((n, d) => n + d.focusMinutes, 0))} in total`}>
      <BarChart data={data} margin={{ left: -16, right: 4, top: 8 }} barCategoryGap="22%">
        {grid}<XAxis dataKey="day" tickFormatter={short} minTickGap={36} {...axis} /><YAxis ticks={ticks} domain={[0, ticks.at(-1)!]} tickFormatter={(m) => (step === 30 ? `${m}m` : `${m / 60}h`)} {...axis} />
        <Tooltip {...tooltip} cursor={{ fill: "var(--hover)" }} labelFormatter={(d) => formatDay(String(d))} formatter={(v) => [formatMinutes(Number(v)), "Focus"]} />
        <Bar dataKey="focusMinutes" name="Focus" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false} />
      </BarChart>
    </Frame>
  );
}

export function WeeksChart({ data }: { data: Analytics["weeks"] }) {
  return (
    <Frame label="Tasks completed and deadlines missed per week, last eight weeks">
      <BarChart data={data} margin={{ left: -24, right: 4, top: 8 }} barGap={2} barCategoryGap="28%">
        {grid}<XAxis dataKey="week" tickFormatter={short} minTickGap={16} {...axis} /><YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltip} cursor={{ fill: "var(--hover)" }} labelFormatter={(d) => `Week of ${short(String(d))}`} />
        <Legend iconType="circle" iconSize={8} formatter={(v) => <span style={{ color: "var(--ink-2)", fontSize: 13 }}>{v}</span>} />
        <Bar dataKey="completed" name="Completed" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false} />
        <Bar dataKey="overdue" name="Missed deadlines" fill="var(--chart-3)" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false} />
      </BarChart>
    </Frame>
  );
}

export function HoursChart({ data }: { data: number[] }) {
  return (
    <Frame label="Tasks completed by hour of the day">
      <BarChart data={data.map((n, h) => ({ h, n }))} margin={{ left: -24, right: 4, top: 8 }} barCategoryGap="18%">
        {grid}<XAxis dataKey="h" tickFormatter={(h) => `${h}:00`} interval={5} {...axis} /><YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltip} cursor={{ fill: "var(--hover)" }} labelFormatter={(h) => `${h}:00 to ${Number(h) + 1}:00`} />
        <Bar dataKey="n" name="Completed" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false} />
      </BarChart>
    </Frame>
  );
}
