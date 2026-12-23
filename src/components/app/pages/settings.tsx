"use client";

import { Download, LogOut, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { disablePush, enablePush, pushAvailable } from "@/client/push";
import { toast } from "@/client/toast";
import { messageOf, resetDemo, run, useData, usePrefs, useProfile, useWorkspace } from "@/client/workspace";
import { analyse } from "@/core/engine/analytics";
import { levelFor, totalXp } from "@/core/engine/gamification";
import { clockFromMinutes, dayKey, formatDay, formatMinutes } from "@/core/time";
import type { Preferences } from "@/core/types";
import { setTheme, THEME_OPTIONS, useTheme } from "../../ui/theme";
import { Button, Card, CardTitle, Field, LinkButton, PageHeader, Segmented, Switch } from "../../ui/primitives";
import { signOut } from "../shell";

const minutesOfClock = (v: string) => { const [h, m] = v.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };
export const WEEKDAYS = [["Mon", 1], ["Tue", 2], ["Wed", 3], ["Thu", 4], ["Fri", 5], ["Sat", 6], ["Sun", 0]] as const;
export const zones = (current: string) => [...new Set([current, "UTC", ...Intl.supportedValuesOf("timeZone")])];

/** Working hours, days and time zone. Shared by Settings and onboarding. */
export function HoursFields({ value, onChange }: { value: Pick<Preferences, "work_start_min" | "work_end_min" | "working_days" | "timezone">; onChange: (next: Partial<Preferences>) => void }) {
  const list = useMemo(() => zones(value.timezone), [value.timezone]);
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start of day">{(p) => <input {...p} type="time" className="field" value={clockFromMinutes(value.work_start_min)} onChange={(e) => e.target.value && onChange({ work_start_min: minutesOfClock(e.target.value) })} />}</Field>
        <Field label="End of day">{(p) => <input {...p} type="time" className="field" value={clockFromMinutes(value.work_end_min)} onChange={(e) => e.target.value && onChange({ work_end_min: minutesOfClock(e.target.value) || 1440 })} />}</Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Working days</legend>
        <div className="flex flex-wrap gap-1.5">{WEEKDAYS.map(([label, d]) => {
          const on = value.working_days.includes(d);
          return <button key={d} type="button" aria-pressed={on} onClick={() => onChange({ working_days: on ? value.working_days.filter((x) => x !== d) : [...value.working_days, d].sort() })} className={`h-9 min-w-12 rounded-lg border px-2.5 text-sm font-medium transition-colors ${on ? "border-violet bg-violet-soft text-violet-ink" : "border-line-strong text-ink-2 hover:bg-hover"}`}>{label}</button>;
        })}</div>
      </fieldset>
      <Field label="Time zone">{(p) => <select {...p} className="field" value={value.timezone} onChange={(e) => onChange({ timezone: e.target.value })}>{list.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</select>}</Field>
    </div>
  );
}

export function SettingsPage() {
  const prefs = usePrefs();
  const mode = useWorkspace((s) => s.mode);
  const theme = useTheme();
  const [hours, setHours] = useState({ work_start_min: prefs.work_start_min, work_end_min: prefs.work_end_min, working_days: prefs.working_days, timezone: prefs.timezone });
  const [focus, setFocus] = useState({ focus_minutes: prefs.focus_minutes, break_minutes: prefs.break_minutes });
  const [busy, setBusy] = useState<string | null>(null);

  async function save(name: string, input: Parameters<typeof run<"updatePreferences">>[1]) {
    setBusy(name);
    const ok = await run("updatePreferences", input);
    setBusy(null);
    if (ok !== undefined) toast.success("Saved.");
  }
  const flip = (key: "notify_deadlines" | "notify_overdue" | "notify_daily_plan" | "notify_focus" | "notify_achievements" | "notify_email") => (value: boolean) => void run("updatePreferences", { [key]: value }, { optimistic: { user_preferences: [{ ...prefs, [key]: value }] } });

  async function push(on: boolean) {
    setBusy("push");
    try {
      await (on ? enablePush() : disablePush());
      await run("updatePreferences", { notify_push: on });
    } catch (e) { toast.error(messageOf(e)); }
    setBusy(null);
  }
  const canPush = mode === "account" && pushAvailable();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" />
      <div className="grid gap-5">
        <Card>
          <CardTitle>Appearance</CardTitle>
          <Segmented label="Theme" value={theme} options={THEME_OPTIONS} onChange={(t) => { setTheme(t); void run("updatePreferences", { theme: t }, { silent: true }); }} />
        </Card>
        <Card>
          <CardTitle hint="Nothing is ever planned outside these.">Working hours</CardTitle>
          <HoursFields value={hours} onChange={(n) => setHours({ ...hours, ...n })} />
          <Button variant="primary" className="mt-5" loading={busy === "hours"} onClick={() => void save("hours", hours)}>Save hours</Button>
        </Card>
        <Card>
          <CardTitle>Focus</CardTitle>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Session length" hint="5 to 120 minutes">{(p) => <input {...p} type="number" min={5} max={120} className="field num" value={focus.focus_minutes || ""} onChange={(e) => setFocus({ ...focus, focus_minutes: Math.round(Number(e.target.value)) })} />}</Field>
            <Field label="Break length" hint="1 to 60 minutes">{(p) => <input {...p} type="number" min={1} max={60} className="field num" value={focus.break_minutes || ""} onChange={(e) => setFocus({ ...focus, break_minutes: Math.round(Number(e.target.value)) })} />}</Field>
          </div>
          <Button variant="primary" className="mt-5" loading={busy === "focus"} disabled={focus.focus_minutes < 5 || focus.focus_minutes > 120 || focus.break_minutes < 1 || focus.break_minutes > 60} onClick={() => void save("focus", focus)}>Save focus settings</Button>
        </Card>
        <Card>
          <CardTitle>Notifications</CardTitle>
          <div className="divide-y divide-line">
            <Switch label="Upcoming deadlines" description="When something is due within a day" checked={prefs.notify_deadlines} onChange={flip("notify_deadlines")} />
            <Switch label="Overdue tasks" description="A nudge with a way to reschedule" checked={prefs.notify_overdue} onChange={flip("notify_overdue")} />
            <Switch label="Daily plan" description="A reminder to plan, on your working days" checked={prefs.notify_daily_plan} onChange={flip("notify_daily_plan")} />
            <Switch label="Focus sessions" description="A chime and an alert when time is up" checked={prefs.notify_focus} onChange={flip("notify_focus")} />
            <Switch label="Achievements" checked={prefs.notify_achievements} onChange={flip("notify_achievements")} />
            <Switch label="Push to this device" disabled={!canPush || busy === "push"} checked={canPush && prefs.notify_push} onChange={(v) => void push(v)} description={canPush ? "Even when TASKNOVA is closed" : mode === "demo" ? "Needs an account" : "Not available in this browser, or not set up on this site"} />
            <Switch label="Daily email" disabled={mode === "demo"} checked={mode === "account" && prefs.notify_email} onChange={flip("notify_email")} description={mode === "demo" ? "Needs an account" : "One summary a day, if this site has email set up"} />
          </div>
        </Card>
        <Card>
          <CardTitle>{mode === "demo" ? "Sample workspace" : "Account"}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <ExportButton />
            {mode === "demo" ? <Button icon={RotateCcw} onClick={() => { resetDemo(); toast.success("Fresh sample data."); }}>Reset sample data</Button>
              : <><LinkButton href="/reset-password">Change password</LinkButton><Button icon={LogOut} onClick={() => void signOut()}>Sign out</Button></>}
          </div>
        </Card>
      </div>
    </div>
  );
}

function ExportButton() {
  return <Button icon={Download} onClick={() => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(useWorkspace.getState().data, null, 2)], { type: "application/json" }));
    link.download = "tasknova-export.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }}>Export my data</Button>;
}

export function ProfilePage() {
  const profile = useProfile();
  const prefs = usePrefs();
  const tasks = useData((d) => d.tasks);
  const focus_sessions = useData((d) => d.focus_sessions);
  const logs = useData((d) => d.productivity_logs);
  const achievements = useData((d) => d.user_achievements);
  const a = useMemo(() => analyse({ tasks, focus_sessions, now: new Date(), tz: prefs.timezone, workingDays: prefs.working_days }), [tasks, focus_sessions, prefs]);
  const level = levelFor(totalXp(logs));
  const [form, setForm] = useState({ display_name: profile.display_name, headline: profile.headline, primary_goal: prefs.primary_goal });
  const [busy, setBusy] = useState(false);

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-6 flex items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-full bg-violet-soft text-2xl font-semibold text-violet-ink" aria-hidden>{(profile.display_name || "?").charAt(0).toUpperCase()}</span>
        <div className="min-w-0"><h1 className="text-2xl font-semibold">{profile.display_name || "Your profile"}</h1><p className="text-ink-2">{profile.headline || `Here since ${formatDay(dayKey(profile.created_at, prefs.timezone), { month: "long", year: "numeric" })}`}</p></div>
      </header>
      <dl className="card mb-5 grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
        {[["Level", `${level.level}, ${level.title}`], ["Completed", `${a.completed} tasks`], ["Focused", formatMinutes(a.focusMinutes)], ["Best streak", `${a.streak.best} days`]].map(([l, v]) => <div key={l} className="p-4"><dt className="text-sm text-ink-3">{l}</dt><dd className="num font-semibold">{v}</dd></div>)}
      </dl>
      <Card className="mb-5">
        <form className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const { primary_goal, ...rest } = form;
          const saved = await Promise.all([run("updateProfile", rest), run("updatePreferences", { primary_goal })]);
          setBusy(false);
          if (saved.every((s) => s !== undefined)) toast.success("Profile saved.");
        }}>
          <Field label="Name">{(p) => <input {...p} className="field" autoComplete="name" maxLength={80} value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />}</Field>
          <Field label="About you" hint="Only you can see this.">{(p) => <input {...p} className="field" maxLength={160} value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} />}</Field>
          <Field label="What you're working toward">{(p) => <input {...p} className="field" maxLength={200} value={form.primary_goal} onChange={(e) => setForm({ ...form, primary_goal: e.target.value })} />}</Field>
          <Button type="submit" variant="primary" loading={busy} className="justify-self-start">Save profile</Button>
        </form>
      </Card>
      <p className="text-sm text-ink-3">{achievements.length} achievements earned. <Link href="/app/progress" className="font-medium text-violet-ink hover:underline">See your progress</Link></p>
    </div>
  );
}
