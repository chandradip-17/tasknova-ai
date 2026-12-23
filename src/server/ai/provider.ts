import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { env } from "../env";

export interface StructuredRequest<S extends z.ZodType> {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  schema: S;
  effort: "low" | "medium" | "high";
  maxTokens?: number;
  timeoutMs?: number;
}

/** Swap vendors by implementing this one method. Returns null whenever a trustworthy answer isn't available. */
export interface AiProvider {
  readonly name: string;
  structured<S extends z.ZodType>(request: StructuredRequest<S>): Promise<z.infer<S> | null>;
}

const log = (level: "warn" | "error", reason: string, detail: Record<string, unknown> = {}) => console[level](JSON.stringify({ level, scope: "ai", reason, ...detail }));

class ClaudeProvider implements AiProvider {
  readonly name = "claude";
  private client: Anthropic;
  constructor(apiKey: string, private model: string) {
    // One retry: the user is waiting, and the built-in engine is a good answer in the meantime.
    this.client = new Anthropic({ apiKey, maxRetries: 1 });
  }

  async structured<S extends z.ZodType>(r: StructuredRequest<S>): Promise<z.infer<S> | null> {
    const started = Date.now();
    try {
      const response = await this.client.beta.messages.parse(
        {
          model: this.model,
          max_tokens: r.maxTokens ?? 16_000,
          system: [{ type: "text", text: r.system, cache_control: { type: "ephemeral" } }],
          messages: r.messages,
          output_config: { effort: r.effort, format: betaZodOutputFormat(r.schema) },
          // If a safety classifier declines, the API retries on an approved fallback model in the same call.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        },
        // The signal caps the whole call including the retry, so the route always answers before the platform cuts it off.
        { timeout: r.timeoutMs ?? 50_000, signal: AbortSignal.timeout((r.timeoutMs ?? 50_000) + 3_000) },
      );
      if (response.stop_reason !== "end_turn" || !response.parsed_output) {
        log("warn", "unusable_output", { stop: response.stop_reason, ms: Date.now() - started });
        return null;
      }
      const checked = r.schema.safeParse(response.parsed_output);
      return checked.success ? checked.data : null;
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) log("error", "bad_api_key");
      else if (error instanceof Anthropic.RateLimitError) log("warn", "provider_rate_limited");
      else if (error instanceof Anthropic.APIConnectionError) log("warn", "unreachable", { ms: Date.now() - started });
      else if (error instanceof Anthropic.APIError) log("error", "api_error", { status: error.status, message: error.message });
      else log("warn", "unparseable_output", { message: error instanceof Error ? error.message : "unknown" });
      return null;
    }
  }
}

let cached: AiProvider | null | undefined;
export function aiProvider(): AiProvider | null {
  if (cached === undefined) cached = env.anthropicKey ? new ClaudeProvider(env.anthropicKey, env.model) : null;
  return cached;
}
