import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModel } from "ai";
import { cleanEnvValue } from "@/lib/utils";

export const PRIMARY_MODEL_ID = "gemini-3.5-flash-lite";
export const BACKUP_MODEL_ID = "openai/gpt-oss-120b";

export interface ModelCandidate {
  provider: "google" | "groq";
  modelId: string;
  model: LanguageModel;
}

export function resolveGenieModelSpec(): {
  provider: "google" | "groq";
  modelId: string;
} {
  const raw = cleanEnvValue(process.env.GENIE_MODEL || process.env.GEMINI_MODEL_ID);
  if (!raw) {
    return { provider: "google", modelId: PRIMARY_MODEL_ID };
  }
  if (raw.startsWith("groq:")) {
    return { provider: "groq", modelId: raw.slice("groq:".length).trim() || BACKUP_MODEL_ID };
  }
  if (raw.startsWith("google:")) {
    return { provider: "google", modelId: raw.slice("google:".length).trim() || PRIMARY_MODEL_ID };
  }
  if (raw.includes("/") || raw.toLowerCase().includes("llama") || raw.toLowerCase().includes("qwen")) {
    return { provider: "groq", modelId: raw };
  }
  return { provider: "google", modelId: raw };
}

export function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { statusCode?: number; status?: number; message?: string; cause?: unknown };
  const code = e.statusCode ?? e.status;
  if (code === 429 || code === 503) return true;
  const msg = String(e.message ?? "").toLowerCase();
  if (
    msg.includes("rate limit") ||
    msg.includes("rate_limit") ||
    msg.includes("resource_exhausted") ||
    msg.includes("quota") ||
    msg.includes("too many requests") ||
    msg.includes("429")
  ) {
    return true;
  }
  return e.cause ? isRateLimitError(e.cause) : false;
}

export function getAvailableModels(): ModelCandidate[] {
  const candidates: ModelCandidate[] = [];
  const primary = resolveGenieModelSpec();

  const googleApiKey = cleanEnvValue(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
  const groqApiKey = cleanEnvValue(process.env.GROQ_API_KEY);
  const backupModelId = cleanEnvValue(process.env.GROQ_MODEL_ID) || BACKUP_MODEL_ID;

  if (primary.provider === "google" && googleApiKey) {
    const provider = createGoogleGenerativeAI({ apiKey: googleApiKey });
    candidates.push({
      provider: "google",
      modelId: primary.modelId,
      model: provider(primary.modelId),
    });
  } else if (primary.provider === "groq" && groqApiKey) {
    const provider = createGroq({ apiKey: groqApiKey });
    candidates.push({
      provider: "groq",
      modelId: primary.modelId,
      model: provider(primary.modelId),
    });
  }

  // Always add Groq openai/gpt-oss-120b fallback if configured and not already primary
  const alreadyHasBackup = candidates.some(
    (c) => c.provider === "groq" && c.modelId === backupModelId,
  );
  if (groqApiKey && !alreadyHasBackup) {
    const provider = createGroq({ apiKey: groqApiKey });
    candidates.push({
      provider: "groq",
      modelId: backupModelId,
      model: provider(backupModelId),
    });
  }

  return candidates;
}

export function getConfiguredProviderSummary(): string {
  const models = getAvailableModels();
  if (models.length === 0) {
    return "No LLM API key configured (set GOOGLE_GENERATIVE_AI_API_KEY or GROQ_API_KEY in .env.local).";
  }
  return models.map((m) => `${m.provider}:${m.modelId}`).join(" -> ");
}
