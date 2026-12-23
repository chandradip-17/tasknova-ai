import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { accountsConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/core/public-env";
import { AppError } from "@/core/store";
import { env } from "./env";

/** Acts as the signed-in user, so Row Level Security applies to every query. */
export async function userClient(): Promise<SupabaseClient> {
  if (!accountsConfigured) throw new AppError("unavailable", "Accounts aren't configured on this deployment.");
  const jar = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (all) => {
        try {
          for (const { name, value, options } of all) jar.set(name, value, options);
        } catch {
          // Server Components can't write cookies; proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

/** Verifies the session with Supabase Auth. The cookie's own claims are never trusted. */
export async function requireUser(): Promise<{ client: SupabaseClient; userId: string }> {
  const client = await userClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new AppError("unauthenticated", "Your session has ended. Sign in again.");
  return { client, userId: data.user.id };
}

/** Bypasses RLS. Only the cron route may use this. */
export function adminClient(): SupabaseClient | null {
  return env.serviceRoleKey && SUPABASE_URL ? createClient(SUPABASE_URL, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}
