import { z } from "zod";
import { isGrounded, narrate, NarrativeSchema, reviewFacts, type Narrative, type ReviewFacts } from "@/core/engine/weekly-review";
import type { PlanSource } from "@/core/types";
import { DemoContextSchema } from "@/server/ai/context-schema";
import { REVIEW_SYSTEM } from "@/server/ai/prompts";
import { openAiSession } from "@/server/ai/session";
import { readJson, route } from "@/server/http";

export const maxDuration = 60;

export type ReviewResponse = { facts: ReviewFacts; narrative: Narrative; source: PlanSource };

export const POST = route(async (request): Promise<ReviewResponse> => {
  const body = await readJson(request, z.object({ context: DemoContextSchema.optional() }));
  const { provider, context } = await openAiSession(request, body.context);
  const prefs = context.user_preferences[0]!;
  const facts = reviewFacts({ ...context, now: new Date(), tz: prefs.timezone, workingDays: prefs.working_days });
  if (provider && facts.completedCount + facts.focusSessions + facts.incompleteCount > 0) {
    const narrative = await provider.structured({ system: REVIEW_SYSTEM, schema: NarrativeSchema, effort: "low", maxTokens: 6000, timeoutMs: 40_000, messages: [{ role: "user", content: JSON.stringify(facts) }] });
    // A review that invents a figure is worse than a plain one.
    if (narrative && narrative.headline && isGrounded(narrative, facts)) return { facts, narrative, source: "claude" };
    if (narrative) console.warn(JSON.stringify({ level: "warn", scope: "ai", reason: "ungrounded_review" }));
  }
  return { facts, narrative: narrate(facts), source: "engine" };
});
