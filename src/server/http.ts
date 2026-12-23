import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/core/store";

const STATUS: Record<AppError["code"], number> = { not_found: 404, invalid: 400, conflict: 409, unauthenticated: 401, rate_limited: 429, unavailable: 503 };
const MAX_BODY = 2_500_000;

/** Same-origin check for state-changing requests, on top of SameSite cookies. */
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) throw new AppError("unauthenticated", "Cross-site requests aren't allowed.");
}

export async function readJson<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw new AppError("invalid", "That's too much data for one request.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new AppError("invalid", "The request isn't valid JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AppError("invalid", parsed.error.issues[0]?.message ?? "That input isn't valid.");
  return parsed.data;
}

/** Wraps a handler: known errors become clean responses, unknown ones are logged and hidden. */
export function route(handler: (request: Request) => Promise<unknown>) {
  return async (request: Request) => {
    try {
      if (request.method !== "GET") assertSameOrigin(request);
      return NextResponse.json(await handler(request), { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof AppError) return NextResponse.json({ error: { code: error.code, message: error.message } }, { status: STATUS[error.code] });
      const ref = crypto.randomUUID().slice(0, 8);
      console.error(JSON.stringify({ level: "error", scope: new URL(request.url).pathname, ref, message: error instanceof Error ? error.message : String(error) }));
      return NextResponse.json({ error: { code: "unavailable", message: `Something went wrong on our side (ref ${ref}).` } }, { status: 500 });
    }
  };
}
