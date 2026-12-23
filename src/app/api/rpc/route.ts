import { z } from "zod";
import { execute, isOp } from "@/core/service";
import { AppError } from "@/core/store";
import { readJson, route } from "@/server/http";
import { requireUser } from "@/server/supabase";
import { SupabaseStore } from "@/server/supabase-store";

/** The single write path for accounts: verify the session, validate, run, return the changed rows. */
export const POST = route(async (request) => {
  const { op, input } = await readJson(request, z.object({ op: z.string().max(60), input: z.unknown() }));
  if (!isOp(op)) throw new AppError("invalid", "Unknown operation.");
  const { client, userId } = await requireUser();
  return execute(op, input ?? {}, { store: new SupabaseStore(client, userId), userId, now: new Date() });
});
