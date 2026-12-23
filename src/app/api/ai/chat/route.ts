import { z } from "zod";
import { describeContext, engineReply, ModelReplySchema, toActions, type NovaReply } from "@/core/nova";
import type { PlanSource } from "@/core/types";
import { DemoContextSchema } from "@/server/ai/context-schema";
import { CHAT_SYSTEM } from "@/server/ai/prompts";
import { openAiSession } from "@/server/ai/session";
import { readJson, route } from "@/server/http";

export const maxDuration = 60;

const Body = z.object({
  message: z.string().trim().min(1, "Type a message first").max(4000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(12000) })).max(12).default([]),
  context: DemoContextSchema.optional(),
});

export type ChatResponse = NovaReply & { source: PlanSource };

export const POST = route(async (request): Promise<ChatResponse> => {
  const body = await readJson(request, Body);
  const { provider, context } = await openAiSession(request, body.context);
  const now = new Date();
  if (provider) {
    // The API needs the first turn to be the user's.
    const history = body.history.slice(body.history.findIndex((m) => m.role === "user"));
    const answer = await provider.structured({
      system: CHAT_SYSTEM,
      schema: ModelReplySchema,
      effort: "low",
      messages: [...(body.history.some((m) => m.role === "user") ? history : []), { role: "user", content: `<workspace>${describeContext(context, now)}</workspace>\n\n${body.message}` }],
    });
    if (answer?.reply.trim()) return { reply: answer.reply.trim().slice(0, 8000), actions: toActions(answer.actions, context.tasks), source: "claude" };
  }
  return { ...engineReply(body.message, context, now), source: "engine" };
});
