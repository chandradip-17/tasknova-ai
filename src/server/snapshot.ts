import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Query } from "@/core/store";
import { TABLE_NAMES, type Snapshot, type TableName, type Tables } from "@/core/types";
import { SupabaseStore } from "./supabase-store";

/** Tables that grow without bound are windowed; everything else a person owns is small. */
export async function loadSnapshot(client: SupabaseClient, userId: string): Promise<Snapshot> {
  const store = new SupabaseStore(client, userId);
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const windows: { [K in TableName]?: Query<Tables[K]> } = {
    schedule_blocks: { gte: { column: "starts_at", value: ago(35) } },
    calendar_events: { gte: { column: "ends_at", value: ago(35) } },
    notifications: { order: { column: "created_at", ascending: false }, limit: 60 },
    ai_conversations: { order: { column: "updated_at", ascending: false }, limit: 30 },
    ai_messages: { order: { column: "created_at", ascending: false }, limit: 300 },
  };
  const rows = await Promise.all(TABLE_NAMES.map((t) => store.list(t, windows[t] as Query<Tables[typeof t]>)));
  return Object.fromEntries(TABLE_NAMES.map((t, i) => [t, rows[i]])) as unknown as Snapshot;
}
