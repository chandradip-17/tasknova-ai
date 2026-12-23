import { z } from "zod";
import { freeSlots, slotMinutes } from "@/core/engine/planner";
import { activeEnergy, rankTasks } from "@/core/engine/priority";
import type { PlanSource } from "@/core/types";
import { DemoContextSchema } from "@/server/ai/context-schema";
import { DAY_SYSTEM } from "@/server/ai/prompts";
import { openAiSession } from "@/server/ai/session";
import { readJson, route } from "@/server/http";

export const maxDuration = 60;

const Body = z.object({ day: z.iso.date(), minutes: z.number().int().min(15).max(960).nullable().default(null), context: DemoContextSchema.optional() });
const Order = z.object({ order: z.array(z.string()), rationale: z.string() });

export type DayResponse = { order: string[]; rationale: string; source: PlanSource };

/** Suggests an order only. The planner turns it into blocks and enforces every limit. */
export const POST = route(async (request): Promise<DayResponse> => {
  const body = await readJson(request, Body);
  const { provider, context } = await openAiSession(request, body.context);
  const prefs = context.user_preferences[0]!;
  const now = new Date();
  const energy = activeEnergy(prefs, now);
  const ranked = rankTasks({ now, tz: prefs.timezone, tasks: context.tasks, dependencies: context.task_dependencies, energy }).filter((s) => s.task.status !== "backlog");

  if (provider && ranked.length > 1) {
    const free = slotMinutes(freeSlots({ day: body.day, now, prefs, events: context.calendar_events }));
    const answer = await provider.structured({
      system: DAY_SYSTEM, schema: Order, effort: "low", maxTokens: 6000, timeoutMs: 30_000,
      messages: [{ role: "user", content: JSON.stringify({
        day: body.day, free_minutes: Math.min(free, body.minutes ?? free), energy: energy ?? "not set",
        tasks: ranked.slice(0, 30).map((s) => ({ id: s.task.id, title: s.task.title, minutes: s.task.estimate_minutes, needs_energy: s.task.energy, score: s.score, why: s.reason, waits_for: s.blockedBy.map((b) => b.id) })),
      }) }],
    });
    const known = new Set(ranked.map((s) => s.task.id));
    const order = [...new Set(answer?.order ?? [])].filter((id) => known.has(id));
    if (order.length) return { order, rationale: answer!.rationale.trim().slice(0, 400), source: "claude" };
  }
  return { order: ranked.map((s) => s.task.id), rationale: energy ? `Ordered by priority score, tuned to your ${energy} energy.` : "Ordered by priority score: deadlines, importance and what unblocks other work.", source: "engine" };
});
