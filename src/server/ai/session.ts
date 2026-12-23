import "server-only";
import { cookies } from "next/headers";
import type { NovaContext } from "@/core/nova";
import { DEMO_COOKIE } from "@/core/public-env";
import { AppError } from "@/core/store";
import { env } from "../env";
import { loadSnapshot } from "../snapshot";
import { requireUser } from "../supabase";
import { assertUserQuota, takeDemoQuota } from "./limits";
import { aiProvider, type AiProvider } from "./provider";

export interface AiSession {
  /** Null means: answer with the built-in engine. */
  provider: AiProvider | null;
  context: NovaContext;
}

/**
 * Decides who is asking and what data NOVA may see. For accounts the context comes
 * from the database under their own session, never from the request. Demo data only
 * exists in the visitor's browser, so there it has to be sent along.
 */
export async function openAiSession(request: Request, demoContext: NovaContext | undefined): Promise<AiSession> {
  if ((await cookies()).has(DEMO_COOKIE)) {
    if (!demoContext) throw new AppError("invalid", "The demo workspace wasn't included.");
    return { provider: env.demoAi && takeDemoQuota(request) ? aiProvider() : null, context: demoContext };
  }
  const { client, userId } = await requireUser();
  const provider = aiProvider();
  if (provider) await assertUserQuota(client);
  return { provider, context: await loadSnapshot(client, userId) };
}
