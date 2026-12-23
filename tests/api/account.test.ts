import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startApi } from "../helpers/api";
import { templatePlan } from "@/core/engine/template-planner";
import { analyse } from "@/core/engine/analytics";
import { TABLE_NAMES, type Snapshot } from "@/core/types";

let api: Awaited<ReturnType<typeof startApi>>;
let rpc: (r: Request) => Promise<Response>;
let snapshot: (r: Request) => Promise<Response>;
type User = Awaited<ReturnType<(typeof api)["sb"]["createUser"]>>;
let alice: User;
let mallory: User;

beforeAll(async () => {
  api = await startApi();
  rpc = (await import("@/app/api/rpc/route")).POST;
  snapshot = (await import("@/app/api/snapshot/route")).GET;
});
afterAll(() => api.sb.close());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  [alice, mallory] = [await api.sb.createUser(), await api.sb.createUser()];
  api.signIn(alice);
});
const run = async (op: string, input: unknown = {}) => {
  const r = await api.call(rpc, { op, input });
  if (r.status !== 200) throw new Error(`${op}: ${r.status} ${r.body.error.message}`);
  return r.body.data;
};
const load = async () => (await api.call(snapshot)).body as Snapshot;

describe("authentication", () => {
  it("turns away visitors without a session, or with a forged one", async () => {
    api.signIn(null);
    expect((await api.call(snapshot)).status).toBe(401);
    expect((await api.call(rpc, { op: "createTask", input: { title: "x" } })).status).toBe(401);
    api.signIn({ ...alice, token: `${alice.token}x` });
    expect((await api.call(snapshot)).status).toBe(401);
  });
  it("refuses requests sent from another site", async () => {
    expect((await api.call(rpc, { op: "createTask", input: { title: "x" } }, { origin: "https://evil.test", host: "localhost" })).status).toBe(401);
    expect((await load()).tasks).toEqual([]);
  });
  it("rejects unknown operations, inherited names and broken JSON", async () => {
    for (const op of ["dropTables", "constructor", "__proto__", "toString"]) expect((await api.call(rpc, { op, input: {} })).status, op).toBe(400);
    expect((await api.call(rpc, "{nope")).status).toBe(400);
  });
});

describe("one person's data", () => {
  it("can't be read, changed, completed or deleted by another", async () => {
    const { id } = await run("createTask", { title: "Alice's secret" });
    api.signIn(mallory);
    expect((await load()).tasks).toEqual([]);
    for (const [op, input] of [["completeTask", { id }], ["updateTask", { id, title: "hacked" }], ["moveTask", { id, status: "archived" }], ["deleteTask", { id }], ["addSubtasks", { task_id: id, titles: ["x"] }], ["applyRescue", { moves: [{ task_id: id, to: "2099-01-01T00:00:00Z" }] }]] as const)
      expect((await api.call(rpc, { op, input })).status, op).toBe(404);
    api.signIn(alice);
    expect((await load()).tasks).toMatchObject([{ title: "Alice's secret", status: "todo", due_at: null }]);
  });
  it("ignores a user id supplied by the client", async () => {
    await run("createTask", { title: "x", user_id: mallory.id });
    api.signIn(mallory);
    expect((await load()).tasks).toEqual([]);
  });
});

describe("the whole journey, stored in Postgres", () => {
  it("goes from an approved plan to a scheduled day, a focus session, completed work and true analytics", async () => {
    await run("updatePreferences", { work_start_min: 0, work_end_min: 1440, working_days: [0, 1, 2, 3, 4, 5, 6], onboarded: true });
    const plan = await run("approvePlan", { draft: templatePlan("Build a startup MVP in 14 days"), source: "engine" });
    let s = await load();
    expect(s.tasks).toHaveLength(plan.tasks);
    expect(Object.keys(s).sort()).toEqual([...TABLE_NAMES].sort());

    const [first] = s.tasks.filter((t) => !s.task_dependencies.some((d) => d.task_id === t.id));
    // Close to midnight the day has no room left; the planner then says so instead of planning.
    if (new Date().getUTCHours() < 22) {
      await run("planDay", { day: new Date().toISOString().slice(0, 10) });
      s = await load();
      expect(s.schedule_blocks.length).toBeGreaterThan(0);
    }
    const started_at = new Date(Date.now() - 20 * 60_000).toISOString();
    await run("logFocus", { id: crypto.randomUUID(), task_id: first!.id, planned_minutes: 20, actual_seconds: 1190, started_at, status: "completed" });
    expect(await run("completeTask", { id: first!.id })).toMatchObject({ unlocked: ["First Task"] });

    s = await load();
    const a = analyse({ ...s, now: new Date(), tz: "UTC", workingDays: [1, 2, 3, 4, 5] });
    expect(a).toMatchObject({ completed: 1, pending: plan.tasks - 1, focusMinutes: 20, focusSessions: 1 });
    expect(s.user_achievements.map((x) => x.achievement_code)).toEqual(["first_task"]);
    // Timestamps come back in one canonical form, so comparing them as text is safe.
    for (const t of s.tasks) expect(t.created_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it("handles edits, repeats, imports, conversations and clean-up", async () => {
    const { id } = await run("createTask", { title: "Weekly", recurrence: "weekly", due_at: "2026-03-11T17:00:00Z", subtasks: ["a"], tags: ["x"] });
    await run("completeTask", { id });
    await run("moveTask", { id, status: "todo", position: 5 });
    await run("completeTask", { id });
    const events = [{ title: "Lecture", starts_at: "2099-03-12T10:00:00Z", ends_at: "2099-03-12T11:00:00Z", external_id: "e1" }];
    expect(await run("importEvents", { events })).toEqual({ imported: 1, duplicates: 0 });
    expect(await run("importEvents", { events })).toEqual({ imported: 0, duplicates: 1 });
    await run("syncNotifications");
    await run("syncNotifications");
    await run("saveExchange", { conversation_id: null, user: "Hi", assistant: "Hello", actions: [], source: "engine" });
    let s = await load();
    expect(s.tasks).toHaveLength(2);
    expect(s.subtasks).toHaveLength(2);
    expect(new Set(s.notifications.map((n) => n.dedupe_key)).size).toBe(s.notifications.length);
    expect(s.ai_messages).toHaveLength(2);
    await run("deleteTask", { id });
    await run("deleteConversation", { id: s.ai_conversations[0]!.id });
    s = await load();
    expect([s.tasks.length, s.subtasks.length, s.ai_messages.length]).toEqual([1, 1, 0]);
  });

  it("still notifies when a due task has the longest title allowed", async () => {
    await run("createTask", { title: "📚".repeat(150), due_at: new Date(Date.now() + 3_600_000).toISOString() });
    await run("createTask", { title: "x".repeat(300), due_at: new Date(Date.now() + 3_600_000).toISOString() });
    await run("syncNotifications");
    expect((await load()).notifications.filter((n) => n.kind === "deadline")).toHaveLength(2);
  });
  it("saves a conversation whose title would be cut in the middle of an emoji", async () => {
    await run("saveExchange", { conversation_id: null, user: `${"a".repeat(79)}🎉 and more`, assistant: "Sure.", actions: [], source: "engine" });
    expect((await load()).ai_conversations[0]!.title).toBe(`${"a".repeat(79)}…`);
  });
  it("reads past PostgREST's 1,000-row page", async () => {
    await api.sb.as(alice.id, "insert into tasks (title) select 'T' || n from generate_series(1, 1203) n");
    const { tasks } = await load();
    expect(new Set(tasks.map((t) => t.id)).size).toBe(1203);
  });
});

it("only stores endpoints of real push services", async () => {
  const { POST } = await import("@/app/api/push/route");
  const keys = { p256dh: "p".repeat(20), auth: "a".repeat(20) };
  for (const endpoint of ["https://internal.test/x", "https://169.254.169.254/latest", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com:8443/x"]) expect((await api.call(POST, { endpoint, keys })).status, endpoint).toBe(400);
  expect((await api.call(POST, { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys })).status).toBe(200);
});

it("keeps the scheduled job behind its secret", async () => {
  const { GET } = await import("@/app/api/cron/notifications/route");
  expect((await api.call(GET)).status).toBe(401);
  vi.stubEnv("CRON_SECRET", "right");
  expect((await api.call(GET, undefined, { authorization: "Bearer wrong" })).status).toBe(401);
  expect((await api.call(GET, undefined, { authorization: "Bearer right" })).status).toBe(503); // no service key here
  vi.unstubAllEnvs();
});
