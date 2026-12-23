import { emptySnapshot, primaryKey, TABLE_NAMES, type Snapshot, type TableName, type Tables } from "./types";

/**
 * The persistence port. Two adapters exist: Supabase (accounts) and browser-local
 * (demo). The service layer is written against this and never knows which it has.
 */
export interface Query<T> {
  eq?: Partial<T>;
  in?: { column: keyof T & string; values: string[] };
  gte?: { column: keyof T & string; value: string };
  lt?: { column: keyof T & string; value: string };
  order?: { column: keyof T & string; ascending: boolean };
  limit?: number;
}

export interface Store {
  list<K extends TableName>(table: K, query?: Query<Tables[K]>): Promise<Tables[K][]>;
  /** With `ignoreDuplicates`, rows whose unique key already exists are skipped and not returned. */
  insert<K extends TableName>(table: K, rows: Tables[K][], opts?: { ignoreDuplicates?: string[] }): Promise<Tables[K][]>;
  update<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>): Promise<Tables[K]>;
  remove(table: TableName, ids: string[]): Promise<void>;
}

/** What an operation changed. The client merges it instead of refetching the workspace. */
export interface Patch {
  upserts: Partial<Snapshot>;
  removed: Partial<Record<TableName, string[]>>;
}

export class AppError extends Error {
  constructor(public code: "not_found" | "invalid" | "conflict" | "unauthenticated" | "rate_limited" | "unavailable", message: string) {
    super(message);
    this.name = "AppError";
  }
}

export function recordingStore(inner: Store): { store: Store; patch: Patch } {
  const patch: Patch = { upserts: {}, removed: {} };
  const note = <K extends TableName>(table: K, rows: Tables[K][]) => {
    const pk = primaryKey(table);
    const list = (patch.upserts[table] ??= [] as never) as Tables[K][];
    for (const row of rows) {
      const id = (row as unknown as Record<string, unknown>)[pk];
      const at = list.findIndex((r) => (r as unknown as Record<string, unknown>)[pk] === id);
      if (at >= 0) list[at] = row;
      else list.push(row);
    }
  };
  return {
    patch,
    store: {
      list: (t, q) => inner.list(t, q),
      async insert(t, rows, opts) {
        if (!rows.length) return [];
        const saved = await inner.insert(t, rows, opts);
        note(t, saved);
        return saved;
      },
      async update(t, id, change) {
        const saved = await inner.update(t, id, change);
        note(t, [saved]);
        return saved;
      },
      async remove(t, ids) {
        if (!ids.length) return;
        await inner.remove(t, ids);
        (patch.removed[t] ??= []).push(...ids);
        const pk = primaryKey(t);
        const kept = patch.upserts[t] as unknown as Record<string, unknown>[] | undefined;
        if (kept) patch.upserts[t] = kept.filter((r) => !ids.includes(r[pk] as string)) as never;
      },
    },
  };
}

/** Mirrors the foreign keys in the schema: what happens to children when a parent goes. */
const CASCADES: { parent: TableName; child: TableName; column: string; action: "delete" | "null" }[] = [
  { parent: "goals", child: "milestones", column: "goal_id", action: "delete" },
  { parent: "goals", child: "projects", column: "goal_id", action: "null" },
  { parent: "goals", child: "tasks", column: "goal_id", action: "null" },
  { parent: "milestones", child: "tasks", column: "milestone_id", action: "null" },
  { parent: "projects", child: "tasks", column: "project_id", action: "null" },
  { parent: "tasks", child: "subtasks", column: "task_id", action: "delete" },
  { parent: "tasks", child: "attachments", column: "task_id", action: "delete" },
  { parent: "tasks", child: "task_dependencies", column: "task_id", action: "delete" },
  { parent: "tasks", child: "task_dependencies", column: "depends_on_id", action: "delete" },
  { parent: "tasks", child: "schedule_blocks", column: "task_id", action: "delete" },
  { parent: "tasks", child: "focus_sessions", column: "task_id", action: "null" },
  { parent: "tasks", child: "productivity_logs", column: "task_id", action: "null" },
  { parent: "ai_conversations", child: "ai_messages", column: "conversation_id", action: "delete" },
];

type Loose = Record<string, unknown>;

/** Pure merge. Unchanged tables keep their identity, so memoised views don't recompute. */
export function applyPatch(snapshot: Snapshot, patch: Patch): Snapshot {
  const next = { ...snapshot } as unknown as Record<TableName, Loose[]>;
  const drop = (table: TableName, ids: string[]) => {
    if (!ids.length) return;
    const gone = new Set(ids);
    const pk = primaryKey(table);
    next[table] = next[table].filter((r) => !gone.has(r[pk] as string));
    for (const c of CASCADES) {
      if (c.parent !== table) continue;
      const hit = next[c.child].filter((r) => gone.has(r[c.column] as string));
      if (!hit.length) continue;
      if (c.action === "delete") drop(c.child, hit.map((r) => r[primaryKey(c.child)] as string));
      else next[c.child] = next[c.child].map((r) => (gone.has(r[c.column] as string) ? { ...r, [c.column]: null } : r));
    }
  };
  for (const table of TABLE_NAMES) drop(table, patch.removed[table] ?? []);
  for (const table of TABLE_NAMES) {
    const rows = patch.upserts[table] as unknown as Loose[] | undefined;
    if (!rows?.length) continue;
    const pk = primaryKey(table);
    const incoming = new Map(rows.map((r) => [r[pk], r]));
    const merged = next[table].map((r) => {
      const fresh = incoming.get(r[pk]);
      if (fresh) incoming.delete(r[pk]);
      return fresh ?? r;
    });
    next[table] = [...merged, ...incoming.values()];
  }
  return next as unknown as Snapshot;
}

/** In-memory adapter used by demo mode (with persistence) and unit tests. */
export class MemoryStore implements Store {
  constructor(public snapshot: Snapshot = emptySnapshot(), private onChange?: (s: Snapshot) => void) {}

  private commit(patch: Patch) {
    this.snapshot = applyPatch(this.snapshot, patch);
    this.onChange?.(this.snapshot);
  }

  async list<K extends TableName>(table: K, q: Query<Tables[K]> = {}): Promise<Tables[K][]> {
    let rows = this.snapshot[table] as unknown as Loose[];
    if (q.eq) for (const [k, v] of Object.entries(q.eq)) rows = rows.filter((r) => r[k] === v);
    if (q.in) rows = rows.filter((r) => q.in!.values.includes(r[q.in!.column] as string));
    if (q.gte) rows = rows.filter((r) => (r[q.gte!.column] as string) >= q.gte!.value);
    if (q.lt) rows = rows.filter((r) => (r[q.lt!.column] as string) < q.lt!.value);
    if (q.order) {
      const { column, ascending } = q.order;
      rows = [...rows].sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : 1) * (ascending ? 1 : -1));
    }
    return structuredClone(q.limit ? rows.slice(0, q.limit) : rows) as unknown as Tables[K][];
  }

  async insert<K extends TableName>(table: K, rows: Tables[K][], opts: { ignoreDuplicates?: string[] } = {}): Promise<Tables[K][]> {
    let fresh = structuredClone(rows) as unknown as Loose[];
    if (opts.ignoreDuplicates) {
      const keyOf = (r: Loose) => JSON.stringify(opts.ignoreDuplicates!.map((c) => r[c]));
      const seen = new Set((this.snapshot[table] as unknown as Loose[]).map(keyOf));
      fresh = fresh.filter((r) => !seen.has(keyOf(r)) && seen.add(keyOf(r)));
    }
    if (fresh.length) this.commit({ upserts: { [table]: fresh } as Partial<Snapshot>, removed: {} });
    return structuredClone(fresh) as unknown as Tables[K][];
  }

  async update<K extends TableName>(table: K, id: string, change: Partial<Tables[K]>): Promise<Tables[K]> {
    const row = (this.snapshot[table] as unknown as Loose[]).find((r) => r[primaryKey(table)] === id);
    if (!row) throw new AppError("not_found", "That item no longer exists.");
    const saved = { ...row, ...change, ...("updated_at" in row ? { updated_at: new Date().toISOString() } : {}) };
    this.commit({ upserts: { [table]: [saved] } as unknown as Partial<Snapshot>, removed: {} });
    return structuredClone(saved) as unknown as Tables[K];
  }

  async remove(table: TableName, ids: string[]): Promise<void> {
    this.commit({ upserts: {}, removed: { [table]: ids } });
  }
}
