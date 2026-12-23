import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TABLE_NAMES } from "@/core/types";
import { startSupabase, type SupabaseStub } from "../helpers/supabase";

let sb: SupabaseStub;
let alice: string;
let mallory: string;
let taskId: string;
let goalId: string;

beforeAll(async () => {
  sb = await startSupabase();
  alice = (await sb.createUser(undefined, undefined, "Alice")).id;
  mallory = (await sb.createUser()).id;
  goalId = (await sb.as<{ id: string }>(alice, "insert into goals (title) values ('Private goal') returning id"))[0]!.id;
  taskId = (await sb.as<{ id: string }>(alice, `insert into tasks (title, goal_id) values ('Private task', '${goalId}') returning id`))[0]!.id;
  await sb.as(alice, `insert into subtasks (task_id, title) values ('${taskId}', 'step')`);
  await sb.as(alice, `insert into productivity_logs (kind, dedupe_key, task_id, xp) values ('task_completed', 'complete:1', '${taskId}', 10)`);
});
afterAll(() => sb.close());

const count = async (who: string | null, table: string) => (await sb.as<{ n: number }>(who, `select count(*)::int as n from ${table}`))[0]!.n;

describe("row level security", () => {
  it("is switched on for every table", async () => {
    const { rows } = await sb.db.query<{ relname: string }>("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and relkind = 'r' and not relrowsecurity");
    expect(rows).toEqual([]);
  });

  it("shows people their own rows and nobody else's, in every table", async () => {
    expect(await count(alice, "tasks")).toBe(1);
    for (const table of [...TABLE_NAMES, "push_subscriptions"]) {
      const key = table === "profiles" ? "id" : "user_id";
      expect((await sb.as(mallory, `select 1 from ${table} where ${key} = '${alice}'`)).length, table).toBe(0);
    }
  });

  it("gives signed-out visitors nothing at all", async () => {
    for (const table of [...TABLE_NAMES, "achievements", "ai_usage"]) await expect(count(null, table), table).rejects.toMatchObject({ code: "42501" });
  });

  it("ignores attempts to change or delete someone else's task", async () => {
    expect(await sb.as(mallory, `update tasks set title = 'hacked' where id = '${taskId}' returning id`)).toEqual([]);
    expect(await sb.as(mallory, `delete from tasks where id = '${taskId}' returning id`)).toEqual([]);
    expect(await sb.as(alice, "select title from tasks")).toEqual([{ title: "Private task" }]);
  });

  it("refuses rows written in someone else's name, or handed over to them", async () => {
    await expect(sb.as(mallory, `insert into tasks (user_id, title) values ('${alice}', 'planted')`)).rejects.toMatchObject({ code: "42501" });
    const [mine] = await sb.as<{ id: string }>(mallory, "insert into tasks (title) values ('mine') returning id");
    await expect(sb.as(mallory, `update tasks set user_id = '${alice}' where id = '${mine!.id}'`)).rejects.toMatchObject({ code: "42501" });
  });

  it("refuses to attach anything to another person's task or goal, even with the right id", async () => {
    await expect(sb.as(mallory, `insert into subtasks (task_id, title) values ('${taskId}', 'x')`)).rejects.toMatchObject({ code: "23503" });
    await expect(sb.as(mallory, `insert into tasks (title, goal_id) values ('x', '${goalId}')`)).rejects.toMatchObject({ code: "23503" });
    await expect(sb.as(mallory, `insert into attachments (task_id, kind, name, url) values ('${taskId}', 'link', 'x', 'https://x.test')`)).rejects.toMatchObject({ code: "23503" });
  });

  it("keeps the points ledger append-only, and each award single", async () => {
    await expect(sb.as(alice, "update productivity_logs set xp = 9999")).rejects.toMatchObject({ code: "42501" });
    await expect(sb.as(alice, "delete from productivity_logs")).rejects.toMatchObject({ code: "42501" });
    await expect(sb.as(alice, "insert into productivity_logs (kind, dedupe_key, xp) values ('task_completed', 'complete:1', 10)")).rejects.toMatchObject({ code: "23505" });
    await expect(sb.as(alice, "update achievements set xp = 1")).rejects.toMatchObject({ code: "42501" });
  });
});

describe("constraints and triggers", () => {
  it("creates a profile and preferences with the account", async () => {
    expect(await sb.as(alice, "select display_name from profiles")).toEqual([{ display_name: "Alice" }]);
    expect(await count(alice, "user_preferences")).toBe(1);
  });
  it("keeps status and completion date in step", async () => {
    await expect(sb.as(alice, `update tasks set status = 'completed' where id = '${taskId}'`)).rejects.toMatchObject({ code: "23514" });
  });
  it("keeps tasks when their goal is deleted, and history when a task is", async () => {
    const [g] = await sb.as<{ id: string }>(alice, "insert into goals (title) values ('Temp') returning id");
    const [t] = await sb.as<{ id: string }>(alice, `insert into tasks (title, goal_id) values ('Kept', '${g!.id}') returning id`);
    await sb.as(alice, `insert into productivity_logs (kind, dedupe_key, task_id, xp) values ('task_created', 'k', '${t!.id}', 0)`);
    await sb.as(alice, `delete from goals where id = '${g!.id}'`);
    expect(await sb.as(alice, `select goal_id, user_id from tasks where id = '${t!.id}'`)).toEqual([{ goal_id: null, user_id: alice }]);
    await sb.as(alice, `delete from tasks where id = '${t!.id}'`);
    expect(await sb.as(alice, "select task_id from productivity_logs where dedupe_key = 'k'")).toEqual([{ task_id: null }]);
  });
  it("removes everything when the account goes", async () => {
    const { id } = await sb.createUser();
    await sb.as(id, "insert into tasks (title) values ('x')");
    await sb.db.query("delete from auth.users where id = $1", [id]);
    expect((await sb.db.query("select 1 from tasks where user_id = $1", [id])).rows).toEqual([]);
  });
});

describe("AI quota", () => {
  const take = async (who: string | null) => (await sb.as<{ ok: boolean }>(who, "select consume_ai_quota(3, 100) as ok"))[0]!.ok;
  it("counts per person and can't be read or reset by them", async () => {
    // The window is a clock minute, so the calls are made in one transaction.
    const one = await sb.as<{ ok: boolean }>(alice, "select consume_ai_quota(3, 100) as ok from generate_series(1, 5)");
    expect(one.map((r) => r.ok)).toEqual([true, true, true, false, false]);
    expect(await take(mallory)).toBe(true);
    await expect(sb.as(alice, "select * from ai_usage")).rejects.toMatchObject({ code: "42501" });
    await expect(sb.as(alice, "delete from ai_usage")).rejects.toMatchObject({ code: "42501" });
    await expect(take(null)).rejects.toMatchObject({ code: "42501" });
  });
});
