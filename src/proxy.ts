import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { accountsConfigured, DEMO_COOKIE, DEMO_COOKIE_OPTIONS, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/core/public-env";

/**
 * Refreshes the session cookie and keeps signed-out visitors out of the workspace.
 * This is only navigation: every API call checks the session again on its own.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const needsAccount = pathname.startsWith("/app") || pathname.startsWith("/onboarding");
  const demo = request.cookies.has(DEMO_COOKIE);
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url));

  if (!accountsConfigured) {
    if (!needsAccount || demo) return NextResponse.next();
    // There is nothing to sign in to here, so a shared workspace link opens the sample workspace.
    request.cookies.set(DEMO_COOKIE, "1");
    const sample = NextResponse.next({ request });
    sample.cookies.set(DEMO_COOKIE, "1", DEMO_COOKIE_OPTIONS);
    return sample;
  }

  let response = NextResponse.next({ request });
  const client = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (all) => {
        for (const { name, value } of all) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of all) response.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await client.auth.getUser();
  const redirect = (path: string) => {
    const r = to(path);
    for (const c of response.cookies.getAll()) r.cookies.set(c);
    return r;
  };
  if (needsAccount && !data.user && !demo) return redirect(`/login?next=${encodeURIComponent(pathname)}`);
  if (data.user && (pathname === "/login" || pathname === "/signup")) return redirect("/app");
  return response;
}

export const config = { matcher: ["/app/:path*", "/onboarding/:path*", "/login", "/signup", "/reset-password"] };
