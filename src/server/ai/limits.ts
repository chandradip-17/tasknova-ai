import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/core/store";

export const LIMITS = { perMinute: 8, perDay: 120, demoPerMinute: 4, demoPerDay: 25 };

/** Fixed-window counter in process memory. Good enough for anonymous traffic; accounts use the database below. */
export class WindowLimiter {
  private hits = new Map<string, { count: number; resets: number }>();
  constructor(private limit: number, private windowMs: number) {}
  take(key: string, now = Date.now()): boolean {
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.resets <= now) this.hits.delete(k);
    const entry = this.hits.get(key);
    if (!entry || entry.resets <= now) {
      this.hits.set(key, { count: 1, resets: now + this.windowMs });
      return true;
    }
    return ++entry.count <= this.limit;
  }
}

const demoMinute = new WindowLimiter(LIMITS.demoPerMinute, 60_000);
const demoDay = new WindowLimiter(LIMITS.demoPerDay, 86_400_000);

/** True when an anonymous visitor may use the live model; otherwise the engine answers. */
export function takeDemoQuota(request: Request): boolean {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  return demoMinute.take(ip) && demoDay.take(ip);
}

/** Counted in Postgres, so the limit holds across every server instance. */
export async function assertUserQuota(client: SupabaseClient): Promise<void> {
  const { data, error } = await client.rpc("consume_ai_quota", { p_per_minute: LIMITS.perMinute, p_per_day: LIMITS.perDay });
  if (error) throw new AppError("unavailable", "NOVA is unavailable right now. Try again in a moment.");
  if (data !== true) throw new AppError("rate_limited", "You've asked NOVA a lot in a short time. Give it a minute and try again.");
}
