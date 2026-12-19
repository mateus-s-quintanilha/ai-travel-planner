// TripCraft AI — Groq adapter (Phase 1, task T009). Fallback engine via Groq's OpenAI-compatible API.

import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

import { AiSdkEngine, buildPlannerPrompt } from "@/lib/engines/ai-sdk";
import type { ResolvedEngine } from "@/lib/env";

const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

/** The provider model behind the Groq engine; shared with the Phase 2 judge. */
export function createGroqModel(resolved: ResolvedEngine, apiKey: string): LanguageModel {
  const groq = createOpenAI({ baseURL: GROQ_BASE_URL, apiKey });
  // Groq serves chat completions; .chat() avoids the Responses API endpoint.
  return groq.chat(resolved.model);
}

export function createGroqEngine(resolved: ResolvedEngine, apiKey: string): AiSdkEngine {
  return new AiSdkEngine(
    {
      id: "groq",
      model: resolved.model,
      languageModel: createGroqModel(resolved, apiKey),
    },
    buildPlannerPrompt,
  );
}
