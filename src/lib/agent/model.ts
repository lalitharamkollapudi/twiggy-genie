import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import type { LanguageModel } from "ai";

export const PRIMARY_MODEL_ID = "gemini-3.5-flash-lite";
export const BACKUP_MODEL_ID = "llama-3.3-70b-versatile";

export interface ModelCandidate {
  provider: "google" | "groq";
  modelId: string;
  model: LanguageModel;
}

export function getAvailableModels(): ModelCandidate[] {
  const candidates: ModelCandidate[] = [];

  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    candidates.push({
      provider: "google",
      modelId: PRIMARY_MODEL_ID,
      model: google(PRIMARY_MODEL_ID),
    });
  }

  if (process.env.GROQ_API_KEY) {
    candidates.push({
      provider: "groq",
      modelId: BACKUP_MODEL_ID,
      model: groq(BACKUP_MODEL_ID),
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
