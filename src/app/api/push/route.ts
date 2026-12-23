import { z } from "zod";
import { readJson, route } from "@/server/http";
import { isPushEndpoint } from "@/server/push-endpoint";
import { requireUser } from "@/server/supabase";
import { toAppError } from "@/server/supabase-store";

const Subscription = z.object({ endpoint: z.string().max(1000).refine(isPushEndpoint, "That isn't a push service we recognise."), keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }) });

export const POST = route(async (request) => {
  const body = await readJson(request, Subscription);
  const { client, userId } = await requireUser();
  await client.from("push_subscriptions").delete().eq("user_id", userId).eq("endpoint", body.endpoint);
  const { error } = await client.from("push_subscriptions").insert({ user_id: userId, endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth });
  if (error) throw toAppError(error);
  return { ok: true };
});

export const DELETE = route(async (request) => {
  const { endpoint } = await readJson(request, z.object({ endpoint: z.string().max(1000) }));
  const { client, userId } = await requireUser();
  const { error } = await client.from("push_subscriptions").delete().eq("user_id", userId).eq("endpoint", endpoint);
  if (error) throw toAppError(error);
  return { ok: true };
});
