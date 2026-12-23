import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

/**
 * A small stand-in for the Supabase HTTP API over a real Postgres (PGlite). It runs the
 * project's own migrations, and every request executes as the `authenticated` role with
 * the caller's id, so Row Level Security, constraints and triggers are the real ones.
 * Only the subset of PostgREST and Auth that the app uses is implemented.
 */
export const STUB_ANON_KEY = "anon-key-for-tests";

const PLATFORM = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text unique, raw_user_meta_data jsonb not null default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`;

interface User { id: string; email: string; password: string; token: string }

const ident = (s: string) => {
  if (!/^[a-z][a-z0-9_]*$/.test(s)) throw new Error(`Unexpected identifier: ${s}`);
  return `"${s}"`;
};
const literal = (s: string) => `'${s.replace(/'/g, "''")}'`;
const reply = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export async function startSupabase() {
  const db = new PGlite();
  await db.exec(PLATFORM);
  const dir = new URL("../../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(file, dir), "utf8"));

  const users = new Map<string, User>();
  const byToken = (request: Request) => [...users.values()].find((u) => request.headers.get("authorization") === `Bearer ${u.token}`) ?? null;

  /** Runs SQL exactly as PostgREST would for this person. Pass null for a signed-out visitor. */
  async function as<T = Record<string, unknown>>(userId: string | null, sql: string): Promise<T[]> {
    return db.transaction(async (tx) => {
      await tx.exec(`set local role ${userId ? "authenticated" : "anon"}; select set_config('request.jwt.claim.sub', ${literal(userId ?? "")}, true);`);
      return (await tx.query<T>(sql)).rows;
    });
  }

  async function createUser(email = `${randomUUID()}@example.test`, password = "correct horse battery", name = ""): Promise<User> {
    const id = randomUUID();
    const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
    const token = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: id, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}.${randomUUID().replace(/-/g, "")}`;
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email, { display_name: name }]);
    const user = { id, email, password, token };
    users.set(email, user);
    return user;
  }

  const publicUser = (u: User) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, app_metadata: { provider: "email" }, user_metadata: {}, identities: [{ id: u.id, provider: "email" }], created_at: new Date().toISOString() });
  const sessionFor = (u: User) => ({ access_token: u.token, refresh_token: `refresh-${u.id}`, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: publicUser(u) });

  async function auth(request: Request, url: URL): Promise<Response> {
    const path = url.pathname.replace("/auth/v1", "");
    const body = request.method === "GET" ? {} : ((await request.json().catch(() => ({}))) as Record<string, string> & { data?: { display_name?: string } });
    if (path === "/signup") {
      if (users.has(body.email!)) return reply(422, { code: 422, error_code: "user_already_exists", msg: "User already registered" });
      return reply(200, sessionFor(await createUser(body.email, body.password, body.data?.display_name)));
    }
    if (path === "/token") {
      const user = url.searchParams.get("grant_type") === "password" ? users.get(body.email!) : [...users.values()].find((u) => body.refresh_token === `refresh-${u.id}`);
      if (!user || (body.password !== undefined && body.password !== user.password)) return reply(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
      return reply(200, sessionFor(user));
    }
    if (path === "/recover") return reply(200, {});
    const user = byToken(request);
    if (!user) return reply(401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
    if (path === "/logout") return reply(204, null);
    if (path === "/user") return reply(200, publicUser(user));
    return reply(404, { msg: "not found" });
  }

  function where(params: URLSearchParams): string {
    const parts: string[] = [];
    for (const [key, value] of params) {
      if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(key)) continue;
      const [, op, arg] = /^(eq|gte|lt|is|in)\.([\s\S]*)$/.exec(value) ?? [];
      const column = `t.${ident(key)}`;
      if (op === "is") parts.push(`${column} is null`);
      else if (op === "in") parts.push(`${column} in (${arg!.slice(1, -1).split(",").map((v) => literal(v.replace(/^"|"$/g, ""))).join(",") || "null"})`);
      else if (op) parts.push(`${column} ${{ eq: "=", gte: ">=", lt: "<" }[op]} ${literal(arg!)}`);
      else throw new Error(`Unsupported filter ${key}=${value}`);
    }
    return parts.length ? `where ${parts.join(" and ")}` : "";
  }

  async function rest(request: Request, url: URL): Promise<Response> {
    const userId = byToken(request)?.id ?? null;
    const name = url.pathname.replace("/rest/v1/", "");
    const prefer = request.headers.get("prefer") ?? "";
    const p = url.searchParams;
    try {
      if (name.startsWith("rpc/")) {
        const args = Object.entries((await request.json()) as Record<string, unknown>).map(([k, v]) => `${ident(k)} => ${literal(String(v))}`).join(", ");
        return reply(200, (await as<{ r: unknown }>(userId, `select public.${ident(name.slice(4))}(${args}) as r`))[0]!.r);
      }
      const table = `public.${ident(name)}`;
      let sql: string;
      if (request.method === "GET") {
        const order = (p.get("order") ?? "").split(",").filter(Boolean).map((o) => `t.${ident(o.split(".")[0]!)} ${o.includes(".desc") ? "desc" : "asc"}`).join(", ");
        sql = `select t.* from ${table} t ${where(p)} ${order ? `order by ${order}` : ""} limit ${Number(p.get("limit") ?? 1000)} offset ${Number(p.get("offset") ?? 0)}`;
      } else if (request.method === "POST") {
        const body = (await request.json()) as Record<string, unknown> | Record<string, unknown>[];
        const rows = Array.isArray(body) ? body : [body];
        const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))].map(ident).join(", ");
        const conflict = prefer.includes("ignore-duplicates") ? `on conflict (${p.get("on_conflict")!.split(",").map(ident).join(", ")}) do nothing` : "";
        sql = `insert into ${table} (${columns}) select ${columns} from json_populate_recordset(null::${table}, ${literal(JSON.stringify(rows))}) ${conflict} returning *`;
      } else if (request.method === "PATCH") {
        const body = (await request.json()) as Record<string, unknown>;
        sql = `update ${table} t set ${Object.keys(body).map((k) => `${ident(k)} = n.${ident(k)}`).join(", ")} from json_populate_record(null::${table}, ${literal(JSON.stringify(body))}) n ${where(p)} returning t.*`;
      } else sql = `delete from ${table} t ${where(p)} returning t.*`;

      const [{ rows }] = (await as<{ rows: unknown[] }>(userId, request.method === "GET" ? `select coalesce(json_agg(r), '[]') as rows from (${sql}) r` : `with r as (${sql}) select coalesce(json_agg(r), '[]') as rows from r`)) as [{ rows: unknown[] }];
      if (request.headers.get("accept")?.includes("vnd.pgrst.object")) return rows.length === 1 ? reply(200, rows[0]) : reply(406, { code: "PGRST116", message: `${rows.length} rows` });
      return reply(request.method === "POST" ? 201 : 200, request.method === "GET" || prefer.includes("representation") ? rows : []);
    } catch (e) {
      const { code = "XX000", message } = e as { code?: string; message: string };
      return reply(code === "42501" ? 403 : code === "23505" || code === "23503" ? 409 : 400, { code, message, details: null, hint: null });
    }
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/auth/v1/")) return auth(request, url);
    if (url.pathname.startsWith("/rest/v1/")) return rest(request, url);
    return reply(404, { message: "not found" });
  }
  return { db, as, createUser, sessionFor, handle, close: () => db.close() };
}
export type SupabaseStub = Awaited<ReturnType<typeof startSupabase>>;
