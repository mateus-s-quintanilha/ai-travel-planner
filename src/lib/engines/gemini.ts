// TripCraft AI — Gemini adapter (Phase 1, task T009). Primary engine on the free tier.

import { createGoogleGenerativeAI } from "@ai-sdk/google";

import { AiSdkEngine, buildPlannerPrompt } from "@/lib/engines/ai-sdk";
import type { ResolvedEngine } from "@/lib/env";

export function createGeminiEngine(resolved: ResolvedEngine, apiKey: string): AiSdkEngine {
  const google = createGoogleGenerativeAI({ apiKey });
  return new AiSdkEngine(
    {
      id: "gemini",
      model: resolved.model,
      languageModel: google(resolved.model),
    },
    buildPlannerPrompt,
  );
}
