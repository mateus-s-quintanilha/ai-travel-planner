// TripCraft AI — Groq adapter (Phase 1, task T009). Fallback engine via Groq's OpenAI-compatible API.

import { createOpenAI } from "@ai-sdk/openai";

import { AiSdkEngine, buildPlannerPrompt } from "@/lib/engines/ai-sdk";
import type { ResolvedEngine } from "@/lib/env";

const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

export function createGroqEngine(resolved: ResolvedEngine, apiKey: string): AiSdkEngine {
  const groq = createOpenAI({ baseURL: GROQ_BASE_URL, apiKey });
  return new AiSdkEngine(
    {
      id: "groq",
      model: resolved.model,
      // Groq serves chat completions; .chat() avoids the Responses API endpoint.
      languageModel: groq.chat(resolved.model),
    },
    buildPlannerPrompt,
  );
}
