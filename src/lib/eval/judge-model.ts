// TripCraft AI — model-backed judge runner (Phase 2).
// Uses the first configured non-demo engine, so the judge runs on the same provider
// the planner uses. Returns undefined when only the demo engine is available, so a
// caller can skip judging instead of asking the deterministic mock for taste scores.

import { generateObject, type LanguageModel } from "ai";

import { resolveEngineChain, type ResolvedEngine } from "@/lib/env";
import { createGeminiModel } from "@/lib/engines/gemini";
import { createGroqModel } from "@/lib/engines/groq";
import {
  buildJudgePrompt,
  JUDGE_SYSTEM_PROMPT,
  JudgeOutput,
  type JudgeInput,
  type JudgeRun,
} from "@/lib/eval/judge";

function modelFor(
  engine: ResolvedEngine,
  env: Record<string, string | undefined>,
): LanguageModel | undefined {
  if (engine.id === "gemini") return createGeminiModel(engine, env.GEMINI_API_KEY ?? "");
  if (engine.id === "groq") return createGroqModel(engine, env.GROQ_API_KEY ?? "");
  return undefined;
}

/** Wraps one language model as a JudgeRun. Injectable so tests can pass a fake model. */
export function judgeRunForModel(model: LanguageModel, signal?: AbortSignal): JudgeRun {
  return async ({ request, itinerary }: JudgeInput) => {
    const { object } = await generateObject({
      model,
      schema: JudgeOutput,
      instructions: JUDGE_SYSTEM_PROMPT,
      prompt: buildJudgePrompt(request, itinerary),
      abortSignal: signal,
    });
    return object;
  };
}

/** The judge runner for the configured engine chain, or undefined with no provider key. */
export function createModelJudgeRun(
  env: Record<string, string | undefined> = process.env,
  signal?: AbortSignal,
): JudgeRun | undefined {
  const { chain } = resolveEngineChain(env);
  const engine = chain.find((entry) => entry.id !== "mock");
  if (!engine) return undefined;
  const model = modelFor(engine, env);
  return model ? judgeRunForModel(model, signal) : undefined;
}
