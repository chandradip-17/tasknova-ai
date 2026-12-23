import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { AppError, type Query, type Store } from "@/core/store";
import { primaryKey, type TableName, type Tables } from "@/core/types";

type Row = Record<string, unknown>;
const PAGE = 1000; // PostgREST's default row cap; without paging, larger lists would be silently cut short

/** Postgres returns "+00:00" with microseconds. One canonical form keeps string comparison valid everywhere. */
export function normalise(row: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) out[k] = k.endsWith("_at") && (typeof v === "string" || v instanceof Date) ? new Date(v).toISOString() : v;
  return out;
}

export function toAppError(error: Pick<PostgrestError, "code" | "message">): AppError {
  console.error(JSON.stringify({ level: "error", scope: "db", code: error.code, message: error.message }));
  if (error.code === "PGRST116") return new AppError("not_found", "That item no longer exists.");
  if (error.code === "23503") return new AppError("invalid", "That refers to something that no longer exists.");
  if (error.code === "23505") return new AppError("conflict", "That already exists.");
  if (error.code === "23514" || error.code === "22P02") return new AppError("invalid", "One of the values isn't allowed.");
  if (error.code === "42501") return new AppError("not_found", "That item no longer exists.");
  return new AppError("unavailable", "We couldn't reach your data. Try again in a moment.");
}

/** Supabase adapter. RLS is the real guard; the explicit owner filter also lets Postgres use the indexes. */
export class SupabaseStore implements Store {
  constructor(private db: SupabaseClient, private userId: string) {}

  private owner = (table: TableName) => (table === "profiles" ? "id" : "user_id");

  async list<K extends TableName>(table: K, q: Query<Tables[K]> = {}): Promise<Tables[K][]> {
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      const size = Math.min(PAGE, (q.limit ?? Infinity) - from);
      let query = this.db.from(table).select("*").eq(this.owner(table), this.userId);
      if (q.eq) for (const [k, v] of Object.entries(q.eq)) query = v === null ? query.is(k, null) : query.eq(k, v as string);
      if (q.in) query = query.in(q.in.column as string, q.in.values);
      if (q.gte) query = query.gte(q.gte.column, q.gte.value);
      if (q.lt) query = query.lt(q.lt.column, q.lt.value);
      if (q.order) query = query.order(q.order.column, { ascending: q.order.ascending });
      const { data, error } = await query.order(primaryKey(table)).range(from, from + size - 1);
      if (error) throw toAppError(error);
      rows.push(...data);
      if (data.length < size || (q.limit && rows.length >= q.limit)) return rows.map(normalise) as unknown as Tables[K][];
    }
  }

  async insert<K extends TableName>(table: K, rows: Tables[K][], opts: { ignoreDuplicates?: string[] } = {}): Promise<Tables[K][]> {
    const query = opts.ignoreDuplicates
      ? this.db.from(table).upsert(rows as unknown as Row[], { onConflict: opts.ignoreDuplicates.join(","), ignoreDuplicates: true })
      : this.db.from(table).insert(rows as unknown as Row[]);
    const { data, error } = await query.select();
    if (error) throw toAppError(error);
    return data.map(normalise) as unknown as Tables[K][];
  }

  async update<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>): Promise<Tables[K]> {
    if (!Object.keys(patch).length) {
      const [row] = await this.list(table, { eq: { [primaryKey(table)]: id } as Partial<Tables[K]> });
      if (!row) throw new AppError("not_found", "That item no longer exists.");
      return row;
    }
    const { data, error } = await this.db.from(table).update(patch as Row).eq(this.owner(table), this.userId).eq(primaryKey(table), id).select().single();
    if (error) throw toAppError(error);
    return normalise(data) as unknown as Tables[K];
  }

  async remove(table: TableName, ids: string[]): Promise<void> {
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await this.db.from(table).delete().eq(this.owner(table), this.userId).in(primaryKey(table), ids.slice(i, i + 100));
      if (error) throw toAppError(error);
    }
  }
}
