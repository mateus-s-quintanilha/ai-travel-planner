// TripCraft AI — Gemini adapter (Phase 1, task T009). Primary engine on the free tier.

import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel } from "ai";

import { AiSdkEngine, buildPlannerPrompt } from "@/lib/engines/ai-sdk";
import type { ResolvedEngine } from "@/lib/env";

/** The provider model behind the Gemini engine; shared with the Phase 2 judge. */
export function createGeminiModel(resolved: ResolvedEngine, apiKey: string): LanguageModel {
  const google = createGoogleGenerativeAI({ apiKey });
  return google(resolved.model);
}

export function createGeminiEngine(resolved: ResolvedEngine, apiKey: string): AiSdkEngine {
  return new AiSdkEngine(
    {
      id: "gemini",
      model: resolved.model,
      languageModel: createGeminiModel(resolved, apiKey),
    },
    buildPlannerPrompt,
  );
}
