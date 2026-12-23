import { describe, expect, it } from "vitest";
import { templatePlan, parseTimeframe } from "@/core/engine/template-planner";
import { describeContext, engineReply, parseMinutes, toActions } from "@/core/nova";
import { PLAN_LIMITS, sanitisePlan, type PlanDraft } from "@/core/plan";
import { iso, NOW, prefs, task, workspace } from "../helpers/fixtures";

const t = (key: string, over = {}) => ({ key, title: `Do ${key}`, description: "", estimate_minutes: 60, priority: "medium" as const, impact: 3, energy: "medium" as const, due_day: 2, depends_on: [] as string[], ...over });
const draft = (tasks: ReturnType<typeof t>[], over: Partial<PlanDraft> = {}): PlanDraft => ({ title: "Goal", summary: "", category: "project", total_days: 10, assumptions: [], phases: [{ title: "One", description: "", start_day: 1, end_day: 10, tasks }], ...over });

describe("AI plan validation", () => {
  it("bounds every number", () => {
    const { plan } = sanitisePlan(draft([t("a", { estimate_minutes: 99999, impact: 40, due_day: 900 }), t("b", { estimate_minutes: -5, impact: NaN })], { total_days: 5000 }));
    expect(plan.total_days).toBe(PLAN_LIMITS.days);
    expect(plan.phases[0]!.tasks).toMatchObject([{ estimate_minutes: 480, impact: 5, due_day: 10 }, { estimate_minutes: 15, impact: 1 }]);
  });
  it("breaks cycles, drops unknown links and says so", () => {
    const { plan, warnings } = sanitisePlan(draft([t("a", { depends_on: ["b", "ghost", "a"] }), t("b", { depends_on: ["c"] }), t("c", { depends_on: ["a"] })]));
    const edges = plan.phases[0]!.tasks.flatMap((x) => x.depends_on.map((d) => [x.key, d]));
    expect(edges).toHaveLength(2);
    expect(warnings).toHaveLength(1);
  });
  it("never makes a task due before the work it depends on", () => {
    const { plan } = sanitisePlan(draft([t("a", { due_day: 1, depends_on: ["b"] }), t("b", { due_day: 2, depends_on: ["c"] }), t("c", { due_day: 7 })]));
    expect(plan.phases[0]!.tasks.map((x) => x.due_day)).toEqual([7, 7, 7]);
  });
  it("caps the size, removes blank tasks and empty phases", () => {
    const phase = (n: number) => ({ title: "P", description: "", start_day: 1, end_day: 2, tasks: Array.from({ length: n }, (_, i) => t(`${i}`)) });
    expect(sanitisePlan(draft([], { phases: Array.from({ length: 20 }, () => phase(50)) })).taskCount).toBe(PLAN_LIMITS.tasks);
    expect(sanitisePlan(draft([t("a", { title: "   " })])).plan.phases).toEqual([]);
  });
  it("warns when the plan can't fit the person's hours", () => {
    expect(sanitisePlan(draft([t("a", { estimate_minutes: 480 }), t("b", { estimate_minutes: 480 })], { total_days: 1 }), prefs(), "2026-03-11").warnings[0]).toMatch(/more work than your working hours/);
  });
  it("produces valid built-in plans for every example goal and length", () => {
    for (const goal of ["I want to prepare for my final examinations in 30 days", "Build a startup MVP in 14 days", "Learn Python in 6 weeks", "Prepare for a hackathon next week", "Launch a portfolio website", "Complete a research project in 6 weeks", "Run a marathon", "x y z w", "परीक्षा की तैयारी"])
      for (const days of [undefined, 1, 2, 3, 7, 45, 365]) {
        const raw = templatePlan(goal, days);
        const { plan, warnings, taskCount } = sanitisePlan(raw);
        expect(warnings, `${goal} ${days}`).toEqual([]);
        expect(taskCount).toBe(raw.phases.flatMap((p) => p.tasks).length);
        expect(taskCount).toBeGreaterThanOrEqual(8);
        for (const p of plan.phases) for (const x of p.tasks) expect(x.due_day <= plan.total_days && x.due_day >= 1, `${goal} ${days}`).toBe(true);
      }
    expect([parseTimeframe("in 30 days"), parseTimeframe("six weeks"), parseTimeframe("a month"), parseTimeframe("someday")]).toEqual([30, 42, 30, null]);
  });
});

describe("NOVA", () => {
  const mine = task({ title: "Write the grant application", estimate_minutes: 120, postponed_count: 3 });
  const ws = workspace({ tasks: [mine, task({ title: "Return library books", estimate_minutes: 20, due_at: iso("2026-03-10") })] });

  it("only accepts listed actions on tasks the person owns", () => {
    const blank = { task_id: null, title: null, priority: null, minutes: null, due_at: null, titles: null, href: null };
    const make = (a: object) => toActions([{ ...blank, ...a } as never], ws.tasks);
    expect(make({ type: "start_focus", task_id: mine.id })).toHaveLength(1);
    expect(make({ type: "start_focus", task_id: crypto.randomUUID() })).toEqual([]);
    expect(make({ type: "delete_everything" })).toEqual([]);
    expect(make({ type: "open", href: "https://evil.test" })).toEqual([]);
    expect(make({ type: "reschedule_task", task_id: mine.id, due_at: "whenever" })).toEqual([]);
    expect(make({ type: "create_task", title: "New", minutes: 45 })).toMatchObject([{ estimate_minutes: 45, priority: "medium" }]);
  });

  it("answers without a model, and never claims to have changed anything", () => {
    const asks = ["What should I work on next?", "I have five pending tasks and only three hours", "Break down the grant application", "I'm stuck", "Do I have any conflicts?", "What's overdue?", "How am I doing this week?", "What's a realistic deadline for the grant application?", "Why is that important?", "hello"];
    for (const q of asks) {
      const r = engineReply(q, ws, NOW);
      expect(r.reply.length, q).toBeGreaterThan(20);
      expect(r.reply, q).not.toMatch(/\b(I've|I have) (added|created|completed|moved|scheduled|updated)|undefined|NaN|\[object/);
      for (const a of r.actions) if ("task_id" in a) expect(ws.tasks.some((x) => x.id === a.task_id)).toBe(true);
    }
    expect(engineReply("I have three hours", ws, NOW).actions).toEqual([{ type: "plan_day", minutes: 180 }]);
    expect(engineReply("anything", workspace(), NOW).reply).toMatch(/empty/);
  });

  it("understands spoken lengths of time", () => {
    expect(["three hours", "1.5 hours", "90 minutes", "1 hour 30 minutes", "five tasks", "10 min"].map(parseMinutes)).toEqual([180, 90, 90, 90, null, null]);
  });

  it("sends the model a bounded view", () => {
    const many = workspace({ tasks: Array.from({ length: 400 }, (_, i) => task({ title: `Task ${i}`, description: "secret ".repeat(100) })) });
    const text = describeContext(many, NOW);
    expect(JSON.parse(text).tasks).toHaveLength(40);
    expect(text).not.toContain("secret");
  });
});
