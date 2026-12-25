import type { UIMessage } from "ai";
import { resolveMcpUrlFromRequest, runAgentStream } from "./run-agent";

export * from "./run-agent";

export interface RunAgentOptions {
  req: Request;
  userId: string;
  messages: UIMessage[];
}

export async function runFoodAgentStream({
  req,
  userId,
  messages,
}: RunAgentOptions): Promise<Response> {
  const auth = req.headers.get("authorization") ?? undefined;
  return runAgentStream({
    mcpUrl: resolveMcpUrlFromRequest(req),
    userId,
    bearerToken: auth,
    messages,
  });
}
