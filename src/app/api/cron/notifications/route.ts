import { timingSafeEqual } from "node:crypto";
import { sendNotification, setVapidDetails } from "web-push";
import { buildNotifications } from "@/core/engine/notifications";
import { SITE_URL } from "@/core/public-env";
import { AppError } from "@/core/store";
import type { Notification, Preferences } from "@/core/types";
import { env } from "@/server/env";
import { route } from "@/server/http";
import { isPushEndpoint } from "@/server/push-endpoint";
import { adminClient } from "@/server/supabase";
import { SupabaseStore } from "@/server/supabase-store";

export const maxDuration = 60;

function authorised(request: Request): boolean {
  const expected = env.cronSecret && Buffer.from(`Bearer ${env.cronSecret}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  return !!expected && expected.length === given.length && timingSafeEqual(expected, given);
}

/** Runs on a schedule: creates due notifications for everyone and delivers them by push or e-mail. */
export const GET = route(async (request) => {
  if (!authorised(request)) throw new AppError("unauthenticated", "Not allowed.");
  const db = adminClient();
  if (!db) throw new AppError("unavailable", "SUPABASE_SERVICE_ROLE_KEY isn't set.");
  const now = new Date();
  const vapid = env.vapid;
  if (vapid) setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  const { data, error } = await db.from("user_preferences").select("*").or("notify_push.eq.true,notify_email.eq.true").order("user_id").limit(1000);
  if (error) throw new AppError("unavailable", "Couldn't read preferences.");
  const totals = { users: 0, pushed: 0, emailed: 0, failed: 0 };

  const people = data as Preferences[];
  for (let i = 0; i < people.length; i += 10) {
    await Promise.all(people.slice(i, i + 10).map(async (prefs) => {
      try {
        await deliver(prefs);
        totals.users++;
      } catch (e) {
        // One person's failure must not stop the rest.
        totals.failed++;
        console.error(JSON.stringify({ level: "error", scope: "cron", message: e instanceof Error ? e.message : String(e) }));
      }
    }));
  }
  return totals;

  async function deliver(prefs: Preferences) {
    const store = new SupabaseStore(db!, prefs.user_id);
    const since = new Date(now.getTime() - 2 * 86_400_000).toISOString();
    const [tasks, blocks, sessions] = await Promise.all([
      store.list("tasks"), store.list("schedule_blocks", { gte: { column: "ends_at", value: since } }), store.list("focus_sessions", { gte: { column: "ended_at", value: since } }),
    ]);
    const drafts = buildNotifications({ now, prefs, tasks, blocks, sessions });
    if (drafts.length) await store.insert("notifications", drafts.map((d) => ({ id: crypto.randomUUID(), user_id: prefs.user_id, read_at: null, delivered_at: null, created_at: now.toISOString(), ...d })), { ignoreDuplicates: ["user_id", "dedupe_key"] });
    const pending = await store.list("notifications", { eq: { delivered_at: null, read_at: null }, gte: { column: "created_at", value: since }, limit: 10 });
    if (!pending.length) return;

    let delivered = false;
    if (prefs.notify_push && vapid) delivered = (await push(prefs.user_id, pending)) || delivered;
    if (prefs.notify_email && env.resend) delivered = (await email(prefs.user_id, pending)) || delivered;
    if (delivered) for (const n of pending) await store.update("notifications", n.id, { delivered_at: now.toISOString() });
  }

  async function push(userId: string, items: Notification[]): Promise<boolean> {
    const { data: subs } = await db!.from("push_subscriptions").select("*").eq("user_id", userId);
    const first = items[0]!;
    const payload = JSON.stringify(items.length === 1 ? { title: first.title, body: first.body, href: first.href } : { title: `${items.length} updates from TASKNOVA`, body: items.map((n) => n.title).slice(0, 3).join(", "), href: "/app" });
    let sent = false;
    for (const s of subs ?? []) {
      if (!isPushEndpoint(s.endpoint)) continue; // rows can also be written directly by their owner
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 });
        totals.pushed++;
        sent = true;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await db!.from("push_subscriptions").delete().eq("id", s.id); // the browser unsubscribed
      }
    }
    return sent;
  }

  async function email(userId: string, items: Notification[]): Promise<boolean> {
    const { data: found } = await db!.auth.admin.getUserById(userId);
    if (!found.user?.email) return false;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.resend!.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.resend!.from, to: found.user.email, subject: items.length === 1 ? items[0]!.title : `${items.length} things on your list`,
        text: `${items.map((n) => `${n.title}\n${n.body}\n${SITE_URL}${n.href}`).join("\n\n")}\n\nChange what you receive: ${SITE_URL}/app/settings`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) totals.emailed++;
    return response.ok;
  }
});
