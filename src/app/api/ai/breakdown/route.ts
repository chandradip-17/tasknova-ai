import { z } from "zod";
import { splitTask } from "@/core/engine/procrastination";
import { AppError } from "@/core/store";
import type { PlanSource } from "@/core/types";
import { DemoContextSchema } from "@/server/ai/context-schema";
import { BREAKDOWN_SYSTEM } from "@/server/ai/prompts";
import { openAiSession } from "@/server/ai/session";
import { readJson, route } from "@/server/http";

export const maxDuration = 60;

const Body = z.object({ task_id: z.uuid(), context: DemoContextSchema.optional() });
const Steps = z.object({ steps: z.array(z.string()) });

export type BreakdownResponse = { steps: string[]; source: PlanSource };

export const POST = route(async (request): Promise<BreakdownResponse> => {
  const body = await readJson(request, Body);
  const { provider, context } = await openAiSession(request, body.context);
  const task = context.tasks.find((t) => t.id === body.task_id);
  if (!task) throw new AppError("not_found", "That task no longer exists.");
  if (provider) {
    const existing = context.subtasks.filter((s) => s.task_id === task.id).map((s) => s.title);
    const answer = await provider.structured({
      system: BREAKDOWN_SYSTEM, schema: Steps, effort: "low", maxTokens: 4000, timeoutMs: 30_000,
      messages: [{ role: "user", content: JSON.stringify({ title: task.title, description: task.description, minutes: task.estimate_minutes, already_listed: existing }) }],
    });
    const steps = answer?.steps.map((s) => s.trim().slice(0, 200)).filter(Boolean).slice(0, 6) ?? [];
    if (steps.length >= 2) return { steps, source: "claude" };
  }
  return { steps: splitTask(task), source: "engine" };
});
