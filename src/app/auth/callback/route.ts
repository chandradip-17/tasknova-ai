import { NextResponse } from "next/server";
import { userClient } from "@/server/supabase";
import { safeNext } from "@/core/redirect";
import { DEMO_COOKIE } from "@/core/public-env";

/** Landing point for e-mail confirmation, password recovery and Google sign-in. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  if (code) {
    try {
      const { error } = await (await userClient()).auth.exchangeCodeForSession(code);
      if (!error) {
        const response = NextResponse.redirect(new URL(next, url.origin));
        response.cookies.delete(DEMO_COOKIE);
        return response;
      }
    } catch {
      // falls through to the error page below
    }
  }
  return NextResponse.redirect(new URL("/login?error=link", url.origin));
}
