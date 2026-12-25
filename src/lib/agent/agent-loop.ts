import { createMCPClient } from "@ai-sdk/mcp";
import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { signSessionToken } from "@/lib/auth/session";
import { getUserProfile } from "@/lib/services/profile";
import { cleanEnvValue } from "@/lib/utils";
import { getAvailableModels } from "./model";
import { buildSystemPrompt } from "./system-prompt";

export interface RunAgentOptions {
  req: Request;
  userId: string;
  messages: UIMessage[];
}

function resolveMcpUrl(req: Request): string {
  const override = cleanEnvValue(process.env.MCP_SERVER_URL);
  if (override) {
    return override;
  }
  const url = new URL(req.url);
  return `${url.origin}/mcp`;
}

async function buildMcpAuthHeaders(
  req: Request,
  userId: string,
  profile: { email: string; name: string } | null,
): Promise<Record<string, string>> {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    return { authorization: auth };
  }
  const jwt = await signSessionToken({
    userId,
    email: profile?.email ?? `${userId}@twiggygenie.local`,
    name: profile?.name ?? "User",
    role: "user",
  });
  return { authorization: `Bearer ${jwt}` };
}

export async function runFoodAgentStream({
  req,
  userId,
  messages,
}: RunAgentOptions): Promise<Response> {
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

  const profile = await getUserProfile(userId);
  const systemPrompt = buildSystemPrompt(profile);

  const mcpClient = await createMCPClient({
    transport: {
      type: "http",
      url: resolveMcpUrl(req),
      headers: await buildMcpAuthHeaders(req, userId, profile),
    },
  });

  try {
    const tools = await mcpClient.tools();
    const modelMessages = await convertToModelMessages(messages);

    let lastError: unknown = null;
    for (const candidate of models) {
      try {
        const result = streamText({
          model: candidate.model,
          system: systemPrompt,
          messages: modelMessages,
          tools,
          stopWhen: stepCountIs(8),
          onError: ({ error }) => {
            console.error(`Stream error on ${candidate.provider}:${candidate.modelId}:`, error);
          },
          onFinish: async () => {
            await mcpClient.close().catch(() => undefined);
          },
        });

        const response = result.toUIMessageStreamResponse();
        response.headers.set("X-Twiggy-Model", `${candidate.provider}:${candidate.modelId}`);
        return response;
      } catch (err) {
        lastError = err;
        console.warn(
          `Model ${candidate.provider}:${candidate.modelId} failed, trying backup if available:`,
          err,
        );
      }
    }

    await mcpClient.close().catch(() => undefined);
    throw lastError ?? new Error("All configured LLM providers failed.");
  } catch (err) {
    await mcpClient.close().catch(() => undefined);
    console.error("Agent loop error:", err);
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Agent execution failed.",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
}
