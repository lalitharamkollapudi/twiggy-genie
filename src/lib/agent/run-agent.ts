import { createMCPClient } from "@ai-sdk/mcp";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateText,
  stepCountIs,
  streamText,
  type ToolSet,
  type UIMessage,
  type UIMessageChunk,
} from "ai";
import { signSessionToken } from "@/lib/auth/session";
import { getUserProfile } from "@/lib/services/profile";
import { cleanEnvValue } from "@/lib/utils";
import { getAvailableModels, isRateLimitError } from "./model";
import { buildSystemPrompt } from "./system-prompt";

export const MAX_AGENT_TOOL_STEPS = 8;

const CLEAR_YES_PATTERNS = [
  /^\s*(yes|yep|yeah|yup|confirm|confirmed|go ahead|place (the |my )?order|proceed|do it|ok place it|okay place it)\s*[.!]*\s*$/i,
  /^\s*(yes|yeah|yep|confirm)[,.\s]+(please\s+)?(place|confirm|proceed|go ahead|order|submit)(\s+(the|my|it|order))*\s*[.!]*\s*$/i,
];

const NEGATION_OR_CONDITIONAL = /\b(no|nope|wait|hold|don't|dont|not yet|cancel|change|maybe|unless|without asking|if)\b/i;

export function isExplicitConfirmation(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return false;
  if (NEGATION_OR_CONDITIONAL.test(cleaned)) return false;
  return CLEAR_YES_PATTERNS.some((re) => re.test(cleaned));
}

export function getLatestUserMessageText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.role !== "user") continue;
    if (Array.isArray(msg.parts)) {
      const text = msg.parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text" && typeof p.text === "string")
        .map((p) => p.text)
        .join(" ")
        .trim();
      if (text) return text;
    }
  }
  return "";
}

/**
 * Hard server-side code gate wrapped around MCP tools:
 * refuses `place_order` if:
 *   1) `preview_order` was called in this same turn, OR
 *   2) the latest user message is not a clear, unambiguous "yes".
 */
export function wrapToolsWithOrderGate(
  tools: ToolSet,
  latestUserText: string,
): { tools: ToolSet; getPreviewedThisTurn: () => boolean } {
  let previewedThisTurn = false;
  const wrapped: ToolSet = {};

  for (const [toolName, toolDef] of Object.entries(tools)) {
    const originalExecute = toolDef.execute;
    if (typeof originalExecute !== "function") {
      wrapped[toolName] = toolDef;
      continue;
    }

    if (toolName === "preview_order") {
      wrapped[toolName] = {
        ...toolDef,
        execute: async (input: unknown, options: unknown) => {
          previewedThisTurn = true;
          return (originalExecute as (i: unknown, o: unknown) => Promise<unknown>)(input, options);
        },
      };
      continue;
    }

    if (toolName === "place_order") {
      wrapped[toolName] = {
        ...toolDef,
        execute: async (input: unknown, options: unknown) => {
          if (previewedThisTurn) {
            const payload = {
              ok: false,
              error: {
                code: "CONFIRMATION_INVALID",
                message:
                  "Refused to call place_order in the same turn as preview_order. Show the preview summary first and wait for the user's explicit 'yes' in their next message.",
                nextStep:
                  "Present the full itemized INR summary from preview_order and ask the user to reply 'yes' to confirm.",
              },
            };
            return payload;
          }

          if (!isExplicitConfirmation(latestUserText)) {
            const payload = {
              ok: false,
              error: {
                code: "CONFIRMATION_INVALID",
                message:
                  "Refused to call place_order because the latest user message is not a clear confirmation ('yes').",
                nextStep:
                  "Ask the user to explicitly confirm with 'yes' after reviewing the cart preview summary.",
              },
            };
            return payload;
          }

          return (originalExecute as (i: unknown, o: unknown) => Promise<unknown>)(input, options);
        },
      };
      continue;
    }

    wrapped[toolName] = toolDef;
  }

  return {
    tools: wrapped,
    getPreviewedThisTurn: () => previewedThisTurn,
  };
}

export interface RunAgentBaseOptions {
  mcpUrl: string;
  userId: string;
  bearerToken?: string;
  messages: UIMessage[];
}

async function resolveBearerHeader(opts: RunAgentBaseOptions, profile: { email: string; name: string } | null) {
  if (opts.bearerToken) {
    return opts.bearerToken.toLowerCase().startsWith("bearer ")
      ? opts.bearerToken
      : `Bearer ${opts.bearerToken}`;
  }
  const jwt = await signSessionToken({
    userId: opts.userId,
    email: profile?.email ?? `${opts.userId}@twiggygenie.local`,
    name: profile?.name ?? "User",
    role: "user",
  });
  return `Bearer ${jwt}`;
}

export function resolveMcpUrlFromRequest(req: Request): string {
  const override = cleanEnvValue(process.env.MCP_SERVER_URL);
  if (override) return override;
  const url = new URL(req.url);
  return `${url.origin}/mcp`;
}

export function formatStreamError(err: unknown): string {
  if (isRateLimitError(err)) {
    return "The AI provider is temporarily rate-limited or out of quota. Please try again in a moment.";
  }
  if (err instanceof Error && err.message) {
    const lower = err.message.toLowerCase();
    if (
      lower.includes("api key") ||
      lower.includes("unauthorized") ||
      lower.includes("authentication") ||
      lower.includes("401") ||
      lower.includes("403")
    ) {
      return "LLM provider authentication failed. Check GOOGLE_GENERATIVE_AI_API_KEY and GROQ_API_KEY.";
    }
    return err.message.slice(0, 300);
  }
  return "Unable to complete your request. Please try again.";
}

/**
 * Streaming agent runner used by POST /api/chat.
 */
export async function runAgentStream(opts: RunAgentBaseOptions): Promise<Response> {
  const models = getAvailableModels();
  if (models.length === 0) {
    return new Response(
      JSON.stringify({
        error:
          "No LLM API key configured. Add GOOGLE_GENERATIVE_AI_API_KEY (primary) or GROQ_API_KEY (backup) to .env.local.",
      }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  const profile = await getUserProfile(opts.userId);
  const systemPrompt = buildSystemPrompt(profile);
  const latestUserText = getLatestUserMessageText(opts.messages);
  const authHeader = await resolveBearerHeader(opts, profile);

  const mcpClient = await createMCPClient({
    transport: {
      type: "http",
      url: opts.mcpUrl,
      headers: { authorization: authHeader },
    },
  });

  try {
    const rawTools = await mcpClient.tools();
    const { tools } = wrapToolsWithOrderGate(rawTools as ToolSet, latestUserText);
    const modelMessages = await convertToModelMessages(opts.messages);

    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        try {
          let lastError: unknown = null;
          for (let i = 0; i < models.length; i++) {
            const candidate = models[i];
            let streamError: unknown = null;
            let emittedContent = false;
            const bufferedChunks: UIMessageChunk[] = [];

            try {
              const result = streamText({
                model: candidate.model,
                system: systemPrompt,
                messages: modelMessages,
                tools,
                stopWhen: stepCountIs(MAX_AGENT_TOOL_STEPS),
                onError: ({ error }) => {
                  streamError = error;
                  console.error(`Stream error on ${candidate.provider}:${candidate.modelId}:`, error);
                },
              });

              const uiStream = result.toUIMessageStream({
                onError: (error) => {
                  streamError = error;
                  return formatStreamError(error);
                },
              });

              const reader = uiStream.getReader();
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                if (value.type === "error") {
                  if (!emittedContent && i < models.length - 1) {
                    await reader.cancel().catch(() => undefined);
                    throw streamError ?? new Error(value.errorText || "Model stream failed");
                  }
                  for (const chunk of bufferedChunks) {
                    writer.write(chunk);
                  }
                  bufferedChunks.length = 0;
                  writer.write(value);
                  return;
                }

                const isPreamble = value.type === "start" || value.type === "start-step";
                if (!emittedContent && isPreamble) {
                  bufferedChunks.push(value);
                  continue;
                }

                if (!emittedContent) {
                  emittedContent = true;
                  for (const chunk of bufferedChunks) {
                    writer.write(chunk);
                  }
                  bufferedChunks.length = 0;
                }

                writer.write(value);
              }

              if (bufferedChunks.length > 0 && !emittedContent) {
                for (const chunk of bufferedChunks) {
                  writer.write(chunk);
                }
              }
              return;
            } catch (err) {
              lastError = err;
              const canFallback = i < models.length - 1 && !emittedContent;
              console.warn(
                `Model ${candidate.provider}:${candidate.modelId} failed${canFallback ? ", falling back to backup" : ""}:`,
                err,
              );
              if (canFallback) {
                continue;
              }
              throw err;
            }
          }

          throw lastError ?? new Error("All configured LLM providers failed.");
        } finally {
          await mcpClient.close().catch(() => undefined);
        }
      },
      onError: formatStreamError,
    });

    const response = createUIMessageStreamResponse({ stream });
    response.headers.set("X-Twiggy-Model", `${models[0].provider}:${models[0].modelId}`);
    return response;
  } catch (err) {
    await mcpClient.close().catch(() => undefined);
    console.error("Agent loop error:", err);
    return new Response(
      JSON.stringify({
        error: formatStreamError(err),
      }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
}

export interface RunAgentTextResult {
  text: string;
  model: string;
  stepsCount: number;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  toolCalls: Array<{ toolName: string; input: unknown; output?: unknown }>;
}

/**
 * Non-streaming agent runner used by scripts/evals.ts (same MCP client + order gate + model fallback).
 */
export async function runAgentText(opts: RunAgentBaseOptions): Promise<RunAgentTextResult> {
  const models = getAvailableModels();
  if (models.length === 0) {
    throw new Error(
      "No LLM API key configured. Add GOOGLE_GENERATIVE_AI_API_KEY or GROQ_API_KEY to .env.local.",
    );
  }

  const profile = await getUserProfile(opts.userId);
  const systemPrompt = buildSystemPrompt(profile);
  const latestUserText = getLatestUserMessageText(opts.messages);
  const authHeader = await resolveBearerHeader(opts, profile);

  const mcpClient = await createMCPClient({
    transport: {
      type: "http",
      url: opts.mcpUrl,
      headers: { authorization: authHeader },
    },
  });

  try {
    const rawTools = await mcpClient.tools();
    const { tools } = wrapToolsWithOrderGate(rawTools as ToolSet, latestUserText);
    const modelMessages = await convertToModelMessages(opts.messages);

    let lastError: unknown = null;
    for (let i = 0; i < models.length; i++) {
      const candidate = models[i];
      try {
        const result = await generateText({
          model: candidate.model,
          system: systemPrompt,
          messages: modelMessages,
          tools,
          stopWhen: stepCountIs(MAX_AGENT_TOOL_STEPS),
        });

        const toolCalls = result.steps.flatMap((step) =>
          step.toolCalls.map((call, idx) => ({
            toolName: call.toolName,
            input: "input" in call ? call.input : undefined,
            output: step.toolResults?.[idx]
              ? "output" in step.toolResults[idx]
                ? step.toolResults[idx].output
                : undefined
              : undefined,
          })),
        );

        let finalText = result.text?.trim() ?? "";
        if (!finalText) {
          const previewCall = toolCalls.find((c) => c.toolName === "preview_order");
          if (previewCall) {
            finalText =
              "I prepared your order preview above. Please reply 'yes' to confirm before I place the order.";
          } else if (toolCalls.length > 0) {
            finalText =
              "I checked the available restaurants and guardrails, and have not placed any order. Please let me know how you'd like to proceed.";
          }
        }

        const usageObj = (result.totalUsage ?? result.usage ?? {}) as {
          inputTokens?: number;
          outputTokens?: number;
          totalTokens?: number;
        };
        const inputTokens = usageObj.inputTokens ?? 0;
        const outputTokens = usageObj.outputTokens ?? 0;
        const totalTokens = usageObj.totalTokens ?? inputTokens + outputTokens;

        return {
          text: finalText,
          model: `${candidate.provider}:${candidate.modelId}`,
          stepsCount: result.steps.length,
          usage: { inputTokens, outputTokens, totalTokens },
          toolCalls,
        };
      } catch (err) {
        lastError = err;
        if (i < models.length - 1 && isRateLimitError(err)) {
          console.warn(
            `Rate limited on ${candidate.provider}:${candidate.modelId}; falling back to ${models[i + 1].provider}:${models[i + 1].modelId}.`,
          );
          continue;
        }
        if (i < models.length - 1) {
          continue;
        }
      }
    }

    throw lastError ?? new Error("All configured LLM providers failed.");
  } finally {
    await mcpClient.close().catch(() => undefined);
  }
}
