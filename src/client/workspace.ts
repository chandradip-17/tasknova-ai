"use client";

import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { activeEnergy, rankTasks, type Scored } from "@/core/engine/priority";
import type { NovaContext } from "@/core/nova";
import { execute, type OpInput, type OpName, type OpResult } from "@/core/service";
import { AppError, applyPatch, MemoryStore, type Patch } from "@/core/store";
import { dayKey } from "@/core/time";
import { emptySnapshot, primaryKey, type Preferences, type Profile, type Snapshot, type TableName } from "@/core/types";
import { demoSnapshot, DEMO_USER_ID } from "./demo-seed";
import { toast } from "./toast";

export type Mode = "demo" | "account";

interface WorkspaceState {
  mode: Mode;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  data: Snapshot;
}

export const useWorkspace = create<WorkspaceState>(() => ({ mode: "demo", status: "idle", error: null, data: emptySnapshot() }));

const DEMO_KEY = "tasknova.demo.v1";
let demoStore: MemoryStore | null = null;

const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

function persistDemo(snapshot: Snapshot, seededOn: string) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify({ seededOn, snapshot }));
  } catch {
    // Storage full or blocked: the demo still works, it just won't survive a reload.
  }
}

function openDemo(fresh = false): Snapshot {
  const today = dayKey(new Date(), browserZone());
  let snapshot: Snapshot | null = null;
  if (!fresh) {
    try {
      const saved = JSON.parse(localStorage.getItem(DEMO_KEY) ?? "null") as { seededOn: string; snapshot: Snapshot } | null;
      // The story is told relative to today, so yesterday's copy is rebuilt.
      if (saved?.seededOn === today) snapshot = { ...emptySnapshot(), ...saved.snapshot };
    } catch {
      // unreadable copy: reseed
    }
  }
  snapshot ??= demoSnapshot(new Date(), browserZone());
  demoStore = new MemoryStore(snapshot, (s) => persistDemo(s, today));
  persistDemo(snapshot, today);
  return snapshot;
}

export async function loadWorkspace(mode: Mode, { quiet = false } = {}): Promise<void> {
  if (!quiet) useWorkspace.setState({ mode, status: "loading", error: null });
  try {
    const data = mode === "demo" ? openDemo() : await request<Snapshot>("/api/snapshot");
    useWorkspace.setState({ mode, status: "ready", data, error: null });
  } catch (error) {
    if (error instanceof AppError && error.code === "unauthenticated") return void window.location.assign("/login");
    if (!quiet) useWorkspace.setState({ status: "error", error: messageOf(error) });
  }
}

export function resetDemo() {
  useWorkspace.setState({ data: openDemo(true), status: "ready" });
}

export const messageOf = (error: unknown) => (error instanceof AppError ? error.message : "Something went wrong. Check your connection and try again.");

/** fetch with typed errors. */
export async function request<T>(url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new AppError("unavailable", "You seem to be offline. Your change wasn't saved.");
  }
  const json = (await response.json().catch(() => null)) as { error?: { code: AppError["code"]; message: string } } | null;
  if (!response.ok) throw new AppError(json?.error?.code ?? "unavailable", json?.error?.message ?? "The server didn't respond properly. Try again.");
  return json as T;
}

/**
 * Runs an operation and merges exactly what changed. With `optimistic`, the UI
 * updates first and only the touched rows are rolled back if the save fails.
 */
export async function run<K extends OpName>(op: K, input: OpInput<K>, opts: { optimistic?: Partial<Snapshot>; silent?: boolean } = {}): Promise<OpResult<K> | undefined> {
  const { mode, data } = useWorkspace.getState();
  let undo: Patch | null = null;
  if (opts.optimistic) {
    undo = { upserts: {}, removed: {} };
    for (const [table, rows] of Object.entries(opts.optimistic) as unknown as [TableName, Record<string, unknown>[]][]) {
      const ids = new Set(rows.map((r) => r[primaryKey(table)]));
      undo.upserts[table] = (data[table] as unknown as Record<string, unknown>[]).filter((r) => ids.has(r[primaryKey(table)])) as never;
    }
    useWorkspace.setState((s) => ({ data: applyPatch(s.data, { upserts: opts.optimistic!, removed: {} }) }));
  }
  try {
    const result =
      mode === "demo"
        ? await execute(op, input, { store: demoStore ?? new MemoryStore(openDemo()), userId: DEMO_USER_ID, now: new Date() })
        : await request<{ data: OpResult<K>; patch: Patch }>("/api/rpc", { op, input });
    useWorkspace.setState((s) => ({ data: applyPatch(s.data, result.patch) }));
    return (result.data ?? null) as OpResult<K>;
  } catch (error) {
    if (undo) useWorkspace.setState((s) => ({ data: applyPatch(s.data, undo) }));
    if (error instanceof AppError && error.code === "unauthenticated" && mode === "account") window.location.assign("/login");
    if (!opts.silent) toast.error(messageOf(error));
    return undefined;
  }
}

/** The slice of the demo workspace NOVA may see. Accounts send nothing: the server reads the database itself. */
function demoContext(): NovaContext | undefined {
  const { mode, data } = useWorkspace.getState();
  if (mode !== "demo") return undefined;
  const { goals, task_dependencies, calendar_events, schedule_blocks, focus_sessions, user_preferences, subtasks } = data;
  return { tasks: data.tasks.slice(-500), goals, task_dependencies, calendar_events, schedule_blocks, focus_sessions, user_preferences, subtasks };
}

export const askAi = <T>(path: "plan" | "chat" | "breakdown" | "day" | "review", body: Record<string, unknown> = {}) => request<T>(`/api/ai/${path}`, { ...body, context: demoContext() });

// ── Selectors ────────────────────────────────────────────────────────────────

export const useData = <T>(select: (s: Snapshot) => T): T => useWorkspace((s) => select(s.data));
export const usePrefs = (): Preferences => useWorkspace((s) => s.data.user_preferences[0]!);
export const useProfile = (): Profile => useWorkspace((s) => s.data.profiles[0]!);

/** Current time, refreshed every half minute so "due today" and the now-line stay true. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function useRanked(now: Date): Scored[] {
  const tasks = useData((d) => d.tasks);
  const dependencies = useData((d) => d.task_dependencies);
  const prefs = usePrefs();
  return useMemo(() => rankTasks({ now, tz: prefs.timezone, tasks, dependencies, energy: activeEnergy(prefs, now) }), [now, tasks, dependencies, prefs]);
}

/** Completes with an instant tick, then reports XP and unlocks from the saved result. */
export async function completeTask(id: string) {
  const task = useWorkspace.getState().data.tasks.find((t) => t.id === id);
  if (!task) return;
  const at = new Date().toISOString();
  const result = await run("completeTask", { id }, { optimistic: { tasks: [{ ...task, status: "completed", completed_at: at }] } });
  if (!result) return;
  toast.success(result.xp ? `Done. +${result.xp} XP` : "Done.", { label: "Undo", run: () => void run("moveTask", { id, status: task.status }) });
  announceUnlocks(result.unlocked);
}

export function announceUnlocks(names: string[] | undefined) {
  for (const name of names ?? []) toast.award(`Achievement unlocked: ${name}`);
}
