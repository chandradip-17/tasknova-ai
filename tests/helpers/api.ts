import { vi } from "vitest";
import { startSupabase } from "./supabase";

/**
 * Runs the real route handlers with a real session cookie, against the stand-in Supabase.
 * Import this before any route: public configuration is read once, at import.
 */
export const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));

export const SUPABASE = "http://supabase.test";
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

export async function startApi() {
  const sb = await startSupabase();
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (!request.url.startsWith(SUPABASE)) throw new Error(`Unexpected network call to ${request.url}`);
    return sb.handle(request);
  });
  type User = Awaited<ReturnType<typeof sb.createUser>>;
  const signIn = (user: User | null) => {
    jar.clear();
    if (user) jar.set("sb-supabase-auth-token", `base64-${Buffer.from(JSON.stringify(sb.sessionFor(user))).toString("base64url")}`);
  };
  const call = async (handler: (r: Request) => Promise<Response>, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await handler(new Request("http://localhost/api/x", { method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), headers }));
    // Tests assert on the shape themselves.
    return { status: response.status, body: (await response.json()) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  return { sb, signIn, call };
}
