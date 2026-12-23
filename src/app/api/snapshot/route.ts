import { route } from "@/server/http";
import { loadSnapshot } from "@/server/snapshot";
import { requireUser } from "@/server/supabase";

export const GET = route(async () => {
  const { client, userId } = await requireUser();
  return loadSnapshot(client, userId);
});
