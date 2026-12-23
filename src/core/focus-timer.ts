/**
 * The focus timer as plain data. Time is always derived from timestamps, never
 * counted by ticks, so throttled tabs, reloads and navigation can't distort it.
 */
export interface FocusTimer {
  id: string;
  phase: "focus" | "break";
  task_id: string | null;
  planned_minutes: number;
  started_at: number;
  /** null while paused */
  running_since: number | null;
  accumulated_ms: number;
}

export type Finish = { state: "running" } | { state: "done" } | { state: "unattended" };

/** A session that ran out this long ago ended while nobody was watching (laptop asleep, tab closed). */
export const UNATTENDED_MS = 5 * 60_000;

export const startTimer = (now: number, input: { phase: FocusTimer["phase"]; task_id: string | null; minutes: number }): FocusTimer => ({
  id: crypto.randomUUID(), phase: input.phase, task_id: input.task_id, planned_minutes: input.minutes, started_at: now, running_since: now, accumulated_ms: 0,
});

const raw = (t: FocusTimer, now: number) => t.accumulated_ms + (t.running_since === null ? 0 : Math.max(0, now - t.running_since));

export const plannedMs = (t: FocusTimer) => t.planned_minutes * 60_000;
export const elapsedMs = (t: FocusTimer, now: number) => Math.min(raw(t, now), plannedMs(t));
export const remainingMs = (t: FocusTimer, now: number) => plannedMs(t) - elapsedMs(t, now);

export const pauseTimer = (t: FocusTimer, now: number): FocusTimer => (t.running_since === null ? t : { ...t, accumulated_ms: elapsedMs(t, now), running_since: null });
export const resumeTimer = (t: FocusTimer, now: number): FocusTimer => (t.running_since === null ? { ...t, running_since: now } : t);

export function checkTimer(t: FocusTimer, now: number): Finish {
  const over = raw(t, now) - plannedMs(t);
  if (over < 0) return { state: "running" };
  return { state: over > UNATTENDED_MS ? "unattended" : "done" };
}

/**
 * A session counts as completed when the time ran out, or when its task was
 * finished after at least five focused minutes. Everything else is recorded
 * with its real length, as a session that ended early.
 */
export function sessionRecord(t: FocusTimer, now: number, opts: { taskDone?: boolean } = {}) {
  const ms = elapsedMs(t, now);
  return {
    id: t.id, task_id: t.task_id, planned_minutes: t.planned_minutes, actual_seconds: Math.floor(ms / 1000),
    started_at: new Date(t.started_at).toISOString(),
    status: ms >= plannedMs(t) || (opts.taskDone && ms >= 5 * 60_000) ? ("completed" as const) : ("abandoned" as const),
  };
}

export function formatCountdown(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
}
