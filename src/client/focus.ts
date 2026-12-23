"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { checkTimer, pauseTimer, resumeTimer, sessionRecord, startTimer, type FocusTimer } from "@/core/focus-timer";
import { toast } from "./toast";
import { announceUnlocks, completeTask, run, useWorkspace } from "./workspace";

/** Running timer, kept outside the page so it continues while you move around the workspace. */
interface FocusState { timer: FocusTimer | null; last: { task_id: string | null; minutes: number } | null }
export const useFocus = create<FocusState>(() => ({ timer: null, last: null }));

const key = () => `tasknova.focus.${useWorkspace.getState().mode}`;

function save(timer: FocusTimer | null) {
  useFocus.setState({ timer });
  try {
    if (timer) localStorage.setItem(key(), JSON.stringify(timer));
    else localStorage.removeItem(key());
  } catch { /* storage blocked: the timer lives only in this page */ }
}

export function restoreFocus() {
  if (useFocus.getState().timer) return;
  try {
    const saved = JSON.parse(localStorage.getItem(key()) ?? "null") as FocusTimer | null;
    if (saved && typeof saved.id === "string" && typeof saved.planned_minutes === "number") useFocus.setState({ timer: saved });
  } catch { /* unreadable: start clean */ }
}

export function beginFocus(task_id: string | null, minutes: number) {
  useFocus.setState({ last: null });
  save(startTimer(Date.now(), { phase: "focus", task_id, minutes }));
  // Asked at the moment it's useful, not on page load.
  if (useWorkspace.getState().data.user_preferences[0]?.notify_focus && typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
}
export const beginBreak = (minutes: number) => { useFocus.setState({ last: null }); save(startTimer(Date.now(), { phase: "break", task_id: null, minutes })); };
export const pause = () => { const { timer } = useFocus.getState(); if (timer) save(pauseTimer(timer, Date.now())); };
export const resume = () => { const { timer } = useFocus.getState(); if (timer) save(resumeTimer(timer, Date.now())); };
export const discard = () => save(null);

let finishing = false;

/** Ends the session and stores what really happened. The timer is kept if saving fails, so no time is lost. */
export async function finishFocus(opts: { taskDone?: boolean } = {}) {
  const { timer } = useFocus.getState();
  if (!timer || finishing) return;
  if (timer.phase === "break") return save(null);
  finishing = true;
  const frozen = pauseTimer(timer, Date.now());
  save(frozen);
  const record = sessionRecord(frozen, Date.now(), opts);
  const saved = record.actual_seconds < 10 ? { xp: 0, unlocked: [] } : await run("logFocus", record);
  finishing = false;
  if (!saved) return;
  save(null);
  if (record.status === "completed") useFocus.setState({ last: { task_id: record.task_id, minutes: Math.round(record.actual_seconds / 60) } });
  if (record.actual_seconds < 10) toast.info("Session cancelled. Nothing was recorded.");
  else toast.success(record.status === "completed" ? `Focus session complete.${saved.xp ? ` +${saved.xp} XP` : ""}` : `Session ended. ${Math.max(1, Math.round(record.actual_seconds / 60))} min recorded.`);
  announceUnlocks(saved.unlocked);
  if (opts.taskDone && record.task_id) await completeTask(record.task_id);
}

function chime() {
  try {
    const ctx = new AudioContext();
    for (const [i, hz] of [523.25, 659.25, 783.99].entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = ctx.currentTime + i * 0.18;
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.12, at + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.75);
    }
    setTimeout(() => void ctx.close(), 2000);
  } catch { /* audio unavailable */ }
}

function notify(title: string, body: string) {
  if (!useWorkspace.getState().data.user_preferences[0]?.notify_focus) return;
  chime();
  try {
    if (document.hidden && typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(title, { body, icon: "/icon.svg" });
  } catch { /* Android only allows notifications from a service worker */ }
}

/** Current time while a timer runs; finishes it when the time is up. Mounted once, in the shell. */
export function useFocusEngine() {
  const timer = useFocus((s) => s.timer);
  useEffect(() => { restoreFocus(); }, []);
  useEffect(() => {
    if (!timer || timer.running_since === null) return;
    const check = () => {
      const { state } = checkTimer(timer, Date.now());
      // "unattended" waits for the person to say whether it counted.
      if (state !== "done") return;
      clearInterval(interval);
      if (timer.phase === "break") { save(null); notify("Break's over", "Ready when you are."); toast.info("Break's over. Ready when you are."); }
      else { notify("Focus session complete", "Nice work. Take a break."); void finishFocus(); }
    };
    const interval = setInterval(check, 500);
    check();
    return () => clearInterval(interval);
  }, [timer]);
}

export function useTick(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const interval = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, [active]);
  return now;
}
