import type { UIMessage } from "ai";
import { getSessionFromRequest } from "@/lib/auth/session";
import { runFoodAgentStream } from "@/lib/agent";

export const maxDuration = 60;

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return new Response(JSON.stringify({ error: "Please log in to chat with Twiggy Genie." }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const body = (await req.json().catch(() => ({}))) as { messages?: UIMessage[] };
  if (!Array.isArray(body.messages)) {
    return new Response(JSON.stringify({ error: "messages array is required." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  return runFoodAgentStream({
    req,
    userId: session.userId,
    messages: body.messages,
  });
}
