import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jar, startApi } from "../helpers/api";
import { demoSnapshot } from "@/client/demo-seed";
import type { AiProvider } from "@/server/ai/provider";

/** What the "model" answers next. Null is a failure of any kind: no key, timeout, refusal, bad JSON. */
let answer: unknown;
let configured = true;
const structured = vi.fn<(request: { system: string; messages: { content: string }[] }) => Promise<unknown>>(async () => answer);
vi.mock("@/server/ai/provider", () => ({ aiProvider: () => (configured ? ({ name: "test", structured } as unknown as AiProvider) : null) }));

let api: Awaited<ReturnType<typeof startApi>>;
type Handler = (r: Request) => Promise<Response>;
let plan: Handler, chat: Handler, day: Handler, review: Handler, breakdown: Handler, rpc: Handler;
let user: Awaited<ReturnType<(typeof api)["sb"]["createUser"]>>;

beforeAll(async () => {
  api = await startApi();
  [plan, chat, day, review, breakdown] = (await Promise.all([import("@/app/api/ai/plan/route"), import("@/app/api/ai/chat/route"), import("@/app/api/ai/day/route"), import("@/app/api/ai/review/route"), import("@/app/api/ai/breakdown/route")])).map((m) => m.POST) as unknown as [Handler, Handler, Handler, Handler, Handler];
  rpc = (await import("@/app/api/rpc/route")).POST;
});
afterAll(() => api.sb.close());
beforeEach(async () => {
  configured = true;
  answer = null;
  structured.mockClear();
  user = await api.sb.createUser();
  api.signIn(user);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
const add = async (title: string, over = {}) => (await api.call(rpc, { op: "createTask", input: { title, ...over } })).body.data.id as string;
const taskCount = async () => (await api.sb.as(user.id, "select 1 from tasks")).length;

const modelPlan = {
  title: "Pass the exam", summary: "S", category: "learning", total_days: 10, assumptions: [],
  phases: [{ title: "Learn", description: "", start_day: 1, end_day: 10, tasks: [
    { key: "a", title: "Read chapter 1", description: "", estimate_minutes: 9999, priority: "high", impact: 9, energy: "high", due_day: 400, depends_on: ["b"] },
    { key: "b", title: "List topics", description: "", estimate_minutes: 30, priority: "high", impact: 4, energy: "low", due_day: 1, depends_on: ["a", "zzz"] },
  ] }],
};

describe("with a model", () => {
  it("returns a checked plan and saves nothing until it's approved", async () => {
    answer = modelPlan;
    const r = await api.call(plan, { goal: "Pass my exam in 10 days" });
    expect(r.body).toMatchObject({ source: "claude", taskCount: 2, notice: null });
    expect(r.body.plan.phases[0].tasks[0]).toMatchObject({ estimate_minutes: 480, impact: 5, due_day: 10 });
    expect(await taskCount()).toBe(0);
    expect((await api.call(rpc, { op: "approvePlan", input: { draft: r.body.plan, source: "claude" } })).status).toBe(200);
    expect(await taskCount()).toBe(2);
  });

  it("offers NOVA's changes as suggestions and drops those it isn't allowed to make", async () => {
    const id = await add("Write essay");
    const blank = { task_id: null, title: null, priority: null, minutes: null, due_at: null, titles: null, href: null };
    answer = { reply: "Start with the essay.", actions: [{ ...blank, type: "set_priority", task_id: id, priority: "critical" }, { ...blank, type: "start_focus", task_id: crypto.randomUUID() }, { ...blank, type: "open", href: "https://evil.test" }] };
    const r = await api.call(chat, { message: "What now?" });
    expect(r.body).toEqual({ reply: "Start with the essay.", source: "claude", actions: [{ type: "set_priority", task_id: id, priority: "critical" }] });
    expect(await api.sb.as(user.id, "select priority from tasks")).toEqual([{ priority: "medium" }]);
  });

  it("shows the model only the asking person's workspace, whatever the request contains", async () => {
    await add("My own task");
    const other = await api.sb.createUser();
    await api.sb.as(other.id, "insert into tasks (title) values ('Someone else''s task')");
    await api.call(chat, { message: "hi", context: demoSnapshot(new Date(), "UTC") });
    const sent = structured.mock.calls[0]![0].messages.at(-1)!.content;
    expect(sent).toContain("My own task");
    expect(sent).not.toMatch(/Someone else|text-reflow/);
  });

  it("ignores made-up ids when ordering the day", async () => {
    const [a, b] = [await add("A", { priority: "critical" }), await add("B")];
    answer = { order: [b, "ghost", b, a], rationale: "B first" };
    expect((await api.call(day, { day: "2026-03-11" })).body).toEqual({ order: [b, a], rationale: "B first", source: "claude" });
  });

  it("throws away a weekly review with invented numbers", async () => {
    const id = await add("A");
    await api.call(rpc, { op: "completeTask", input: { id } });
    const text = { achievements: ["Good week"], patterns: [], improvements: [] };
    answer = { headline: "You finished 1 task", ...text };
    expect((await api.call(review, {})).body.source).toBe("claude");
    answer = { headline: "You finished 38 tasks", ...text };
    expect((await api.call(review, {})).body).toMatchObject({ source: "engine", facts: { completedCount: 1 } });
  });

  it("limits how often one person can ask", async () => {
    answer = { reply: "ok", actions: [] };
    // More than two windows' worth, so it holds even if the clock minute turns over half way.
    const statuses: number[] = [];
    for (let i = 0; i < 18; i++) statuses.push((await api.call(chat, { message: "hi" })).status);
    expect(statuses[0]).toBe(200);
    expect(statuses).toContain(429);
  });
});

describe("when the model fails or isn't configured", () => {
  it.each([["fails", true], ["isn't configured", false]])("every feature still answers when it %s", async (_, on) => {
    configured = on;
    const id = await add("Write the report", { estimate_minutes: 90 });
    const results = await Promise.all([api.call(plan, { goal: "Learn Python in 30 days" }), api.call(chat, { message: "What should I do next?" }), api.call(day, { day: "2026-03-11" }), api.call(review, {}), api.call(breakdown, { task_id: id })]);
    for (const r of results) expect(r).toMatchObject({ status: 200, body: { source: "engine" } });
    const [p, c, , , b] = results;
    expect(p!.body.taskCount).toBeGreaterThan(5);
    expect(p!.body.notice).toMatch(/built-in template/);
    expect(c!.body.reply).toContain("Write the report");
    expect(b!.body.steps.length).toBeGreaterThanOrEqual(2);
  });
});

describe("access", () => {
  it("needs a session or the demo", async () => {
    api.signIn(null);
    for (const [h, body] of [[plan, { goal: "Learn Python" }], [chat, { message: "hi" }], [day, { day: "2026-03-11" }], [review, {}]] as const) expect((await api.call(h, body)).status).toBe(401);
    expect(structured).not.toHaveBeenCalled();
  });
  it("answers demo visitors from their own data without spending on the model", async () => {
    api.signIn(null);
    jar.set("tasknova_demo", "1");
    const context = demoSnapshot(new Date(), "UTC");
    expect((await api.call(chat, { message: "What should I work on next?", context })).body).toMatchObject({ source: "engine", reply: expect.stringContaining("text-reflow") });
    expect((await api.call(chat, { message: "hi" })).status).toBe(400);
    expect((await api.call(chat, { message: "hi", context: { ...context, user_preferences: [] } })).status).toBe(400);
    expect(structured).not.toHaveBeenCalled();
  });
  it("rejects input that is empty or oversized", async () => {
    expect((await api.call(plan, { goal: "x" })).status).toBe(400);
    expect((await api.call(chat, { message: "" })).status).toBe(400);
    expect((await api.call(chat, { message: "x".repeat(5000) })).status).toBe(400);
  });
});
