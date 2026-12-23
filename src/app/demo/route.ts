import { NextResponse } from "next/server";
import { DEMO_COOKIE, DEMO_COOKIE_OPTIONS } from "@/core/public-env";

/** Opens the sample workspace. Everything in it lives in this browser. */
export function GET(request: Request) {
  const response = NextResponse.redirect(new URL(new URL(request.url).searchParams.has("plan") ? "/app/goals/new" : "/app", request.url));
  response.cookies.set(DEMO_COOKIE, "1", DEMO_COOKIE_OPTIONS);
  return response;
}
