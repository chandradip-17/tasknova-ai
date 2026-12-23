"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { stashGoal } from "@/client/handoff";
import { loadWorkspace, run, usePrefs, useProfile, useWorkspace, type Mode } from "@/client/workspace";
import type { Preferences } from "@/core/types";
import { HoursFields } from "../app/pages/settings";
import { Mark } from "../ui/brand";
import { Button, EmptyState, Field, Progress, Segmented, Skeleton } from "../ui/primitives";
import { setTheme, THEME_OPTIONS, useTheme } from "../ui/theme";
import { RefreshCw, WifiOff } from "lucide-react";

export function Onboarding({ mode }: { mode: Mode }) {
  const status = useWorkspace((s) => s.status);
  const error = useWorkspace((s) => s.error);
  const done = useWorkspace((s) => s.mode === "account" && s.status === "ready" && !!s.data.user_preferences[0]?.onboarded_at);
  useEffect(() => { void loadWorkspace(mode); }, [mode]);
  // Only for people who arrive here already set up; finishing below navigates by itself.
  const [arrivedDone, setArrivedDone] = useState<boolean | null>(null);
  if (status === "ready" && arrivedDone === null) setArrivedDone(done);
  useEffect(() => { if (arrivedDone) window.location.replace("/app"); }, [arrivedDone]);

  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 py-8 sm:py-14">
      <Mark className="mb-8 size-10" />
      {status === "error" ? <EmptyState icon={WifiOff} title="We couldn't load your workspace" action={<Button variant="primary" icon={RefreshCw} onClick={() => void loadWorkspace(mode)}>Try again</Button>}>{error}</EmptyState>
        : status === "ready" ? <Steps /> : <div role="status" aria-label="Loading"><Skeleton className="mb-3 h-9 w-72" /><Skeleton className="h-40 w-full" /></div>}
    </main>
  );
}

function Steps() {
  const prefs = usePrefs();
  const profile = useProfile();
  const theme = useTheme();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(profile.display_name);
  const [form, setForm] = useState(() => ({
    primary_goal: prefs.primary_goal, work_start_min: prefs.work_start_min, work_end_min: prefs.work_end_min, working_days: prefs.working_days, focus_minutes: prefs.focus_minutes,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || prefs.timezone,
  }));
  const set = (n: Partial<Preferences>) => setForm({ ...form, ...n } as typeof form);

  async function finish(skipped = false) {
    setBusy(true);
    const named = name !== profile.display_name ? await run("updateProfile", { display_name: name }) : null;
    // Skipping still stores the detected time zone, so "today" is right from the start.
    const ok = named !== undefined && (await run("updatePreferences", skipped ? { timezone: form.timezone, onboarded: true } : { ...form, theme, onboarded: true }));
    if (ok === undefined || ok === false) return setBusy(false);
    const goal = skipped ? "" : form.primary_goal.trim();
    if (goal) stashGoal(goal);
    window.location.assign(goal ? "/app/goals/new" : "/app");
  }

  const titles = ["What are you working toward?", "When do you work?", "How do you like to focus?"];
  return (
    <form className="flex flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); if (step < 2) setStep(step + 1); else void finish(); }}>
      <Progress value={((step + 1) / 3) * 100} label={`Step ${step + 1} of 3`} className="mb-8 !h-1.5" />
      <h1 className="text-3xl font-semibold" key={step}>{titles[step]}</h1>
      <div className="mt-6 grid gap-5" key={`f${step}`}>
        {step === 0 && <>
          <Field label="Your main goal" hint="Optional. NOVA can turn it into a plan next.">{(p) => <textarea {...p} autoFocus rows={3} className="field !text-base" maxLength={200} placeholder="Launch my portfolio site by March" value={form.primary_goal} onChange={(e) => set({ primary_goal: e.target.value })} />}</Field>
          <Field label="What should we call you?" hint="Optional">{(p) => <input {...p} className="field" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        </>}
        {step === 1 && <><p className="-mt-3 text-ink-2">Plans always stay inside these hours.</p><HoursFields value={form} onChange={set} /></>}
        {step === 2 && <>
          <div className="grid gap-1.5"><p className="text-sm font-medium">Focus session</p><Segmented label="Focus session" value={String(form.focus_minutes)} onChange={(v) => set({ focus_minutes: Number(v) })} options={["15", "25", "50", "90"].map((v) => ({ value: v, label: `${v} min` }))} /></div>
          <div className="grid gap-1.5"><p className="text-sm font-medium">Theme</p><Segmented label="Theme" value={theme} onChange={setTheme} options={THEME_OPTIONS} /></div>
        </>}
      </div>
      <div className="mt-10 flex items-center gap-2">
        {step > 0 && <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep(step - 1)}>Back</Button>}
        <Button variant="ghost" className="ml-auto" disabled={busy} onClick={() => void finish(true)}>Skip setup</Button>
        <Button type="submit" variant="primary" loading={busy} disabled={step === 1 && !form.working_days.length}>{step < 2 ? "Continue" : "Finish"}</Button>
      </div>
    </form>
  );
}
