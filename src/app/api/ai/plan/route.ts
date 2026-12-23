import { z } from "zod";
import { PlanDraftSchema, sanitisePlan, type PlanCheck } from "@/core/plan";
import { templatePlan } from "@/core/engine/template-planner";
import { addDays, dayKey, formatMinutes, weekdayOf } from "@/core/time";
import type { PlanSource } from "@/core/types";
import { DemoContextSchema } from "@/server/ai/context-schema";
import { PLAN_SYSTEM } from "@/server/ai/prompts";
import { openAiSession } from "@/server/ai/session";
import { readJson, route } from "@/server/http";

export const maxDuration = 120;

const Body = z.object({
  goal: z.string().trim().min(4, "Describe your goal in a few words").max(1000),
  days: z.number().int().min(1).max(365).nullable().default(null),
  /** "Make it lighter": revises `current` instead of starting over. */
  revision: z.object({ current: PlanDraftSchema, request: z.string().trim().min(2).max(500) }).nullable().default(null),
  context: DemoContextSchema.optional(),
});

export type PlanResponse = PlanCheck & { source: PlanSource; notice: string | null };

export const POST = route(async (request): Promise<PlanResponse> => {
  const body = await readJson(request, Body);
  const { provider, context } = await openAiSession(request, body.context);
  const prefs = context.user_preferences[0]!;
  const now = new Date();
  const today = dayKey(now, prefs.timezone);

  if (provider) {
    const workdays = Array.from({ length: 7 }, (_, i) => addDays(today, i)).filter((d) => prefs.working_days.includes(weekdayOf(d))).length;
    const hours = ((prefs.work_end_min - prefs.work_start_min) / 60) * 0.7;
    const openMinutes = context.tasks.filter((t) => t.status !== "completed" && t.status !== "archived").reduce((n, t) => n + t.estimate_minutes, 0);
    const brief = [
      `Goal: ${body.goal}`,
      body.days ? `Time available: ${body.days} days` : "Time available: use what the goal says, or choose a realistic span and note it as an assumption",
      `Today is ${today}. They work ${workdays} days a week with about ${hours.toFixed(1)} realistic hours each day, and already have ${formatMinutes(openMinutes)} of other open work.`,
    ].join("\n");
    const draft = await provider.structured({
      system: PLAN_SYSTEM,
      schema: PlanDraftSchema,
      effort: "medium",
      timeoutMs: 100_000,
      messages: [{ role: "user", content: body.revision ? `${brief}\n\nCurrent plan:\n${JSON.stringify(body.revision.current)}\n\nRequested change: ${body.revision.request}` : brief }],
    });
    if (draft) {
      const check = sanitisePlan(draft, prefs, today);
      if (check.taskCount) return { ...check, source: "claude", notice: null };
    }
  }

  if (body.revision) return { ...sanitisePlan(body.revision.current, prefs, today), source: "engine", notice: "NOVA can't rewrite plans without its AI model. You can still edit every task below." };
  return {
    ...sanitisePlan(templatePlan(body.goal, body.days ?? undefined), prefs, today),
    source: "engine",
    notice: provider ? "The AI model didn't answer in time, so this plan comes from a built-in template." : "This plan comes from a built-in template. Connect an AI model for one written specifically for your goal.",
  };
});
