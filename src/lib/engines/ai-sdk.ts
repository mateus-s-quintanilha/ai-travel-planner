// TripCraft AI — shared AI SDK plumbing for the hosted engines (Phase 1, task T009).
// Gemini and Groq differ only in the language model they hand over, so the streaming,
// completed-day forwarding, usage mapping and error mapping live here once.

import { streamObject, type LanguageModel } from "ai";

import { PLANNER_SYSTEM_PROMPT } from "@/lib/agent/planner";
import type { EngineId } from "@/lib/env";
import { Itinerary, type DayPlan, type TripRequest } from "@/lib/schemas/trip";

import {
  EngineError,
  fromAiSdkError,
  type EngineResult,
  type EngineUsage,
  type GenerateOptions,
  type ItineraryChunk,
  type PlanEngine,
} from "@/lib/engines/types";

export interface AiSdkEngineConfig {
  id: Exclude<EngineId, "mock">;
  model: string;
  languageModel: LanguageModel;
}

export type PromptBuilder = (request: TripRequest, repairIssues: string[]) => string;

/**
 * Billed price in USD per 1M tokens. Gemini runs on the free tier in this project, so its
 * billed cost is $0; Groq is pay-as-you-go at the list price below.
 */
export interface TokenPrice {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

export const BILLED_PRICES: Record<string, TokenPrice> = {
  "groq:openai/gpt-oss-120b": { inputPerMillionUsd: 0.33, outputPerMillionUsd: 0.71 },
};

/** Converts token usage to milli-cents (1/100,000 USD). Unknown or free models cost 0. */
export function costMilliCentsFor(
  engineId: string,
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const price = BILLED_PRICES[`${engineId}:${model}`];
  if (!price) return 0;
  const usd =
    (inputTokens * price.inputPerMillionUsd + outputTokens * price.outputPerMillionUsd) / 1_000_000;
  return Math.round(usd * 100_000);
}

/** Default prompt: the planner's system rules, the request as JSON, and any repair feedback. */
export function buildPlannerPrompt(request: TripRequest, repairIssues: string[]): string {
  const today = new Date().toISOString().slice(0, 10);
  const parts = [
    PLANNER_SYSTEM_PROMPT,
    "",
    `Today's date: ${today}`,
    "Trip request (JSON):",
    JSON.stringify(request),
  ];
  if (repairIssues.length > 0) {
    parts.push(
      "",
      "Your previous answer failed validation. Fix every issue below and return the complete itinerary:",
      ...repairIssues.map((issue) => `- ${issue}`),
    );
  }
  return parts.join("\n");
}

/**
 * Streams the itinerary through the model and yields each day once it is complete.
 * Throws EngineError before the first chunk on pre-stream failures (failover-safe).
 */
export async function* streamItinerary(
  config: AiSdkEngineConfig,
  request: TripRequest,
  buildPrompt: PromptBuilder,
  options: GenerateOptions = {},
): AsyncGenerator<ItineraryChunk, EngineResult, void> {
  const prompt = buildPrompt(request, options.repairIssues ?? []);
  let forwarded = 0;

  try {
    const result = streamObject({
      model: config.languageModel,
      schema: Itinerary,
      prompt,
      abortSignal: options.signal,
    });

    // Partial objects arrive as the model writes. Only completed day plans are
    // forwarded (as the engine contract requires), so each chunk is schema-valid.
    const emitted = new Set<number>();
    for await (const partial of result.partialObjectStream) {
      const days = (partial.days ?? []) as Partial<DayPlan>[];
      // A day is complete once a later day has started; the final day waits for object().
      for (let i = 0; i < days.length - 1; i++) {
        if (emitted.has(i)) continue;
        const parsed = Itinerary.shape.days.element.safeParse(days[i]);
        if (!parsed.success) continue;
        emitted.add(i);
        yield { index: forwarded, partial: { days: [parsed.data] } };
        forwarded += 1;
      }
    }

    const object = await result.object;
    const usage = await result.usage;
    const finalUsage: EngineUsage = {
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
      totalTokens: usage.totalTokens ?? 0,
      costMilliCents: costMilliCentsFor(
        config.id,
        config.model,
        usage.inputTokens ?? 0,
        usage.outputTokens ?? 0,
      ),
    };

    // Forward the final day(s) that were not emitted during streaming.
    for (let i = 0; i < object.days.length; i++) {
      if (emitted.has(i)) continue;
      yield { index: forwarded, partial: { days: [object.days[i]] } };
      forwarded += 1;
    }

    return {
      itinerary: object,
      engineUsed: config.id,
      model: config.model,
      usage: finalUsage,
      demoMode: false,
    };
  } catch (error) {
    if (error instanceof EngineError) throw error;
    throw fromAiSdkError(error, config.id);
  }
}

/** Adapter base: subclasses supply the language model and the prompt builder. */
export class AiSdkEngine implements PlanEngine {
  readonly id: Exclude<EngineId, "mock">;
  readonly model: string;
  private readonly config: AiSdkEngineConfig;
  private readonly buildPrompt: PromptBuilder;

  constructor(config: AiSdkEngineConfig, buildPrompt: PromptBuilder) {
    this.config = config;
    this.id = config.id;
    this.model = config.model;
    this.buildPrompt = buildPrompt;
  }

  generate(request: TripRequest, options?: GenerateOptions) {
    return streamItinerary(this.config, request, this.buildPrompt, options);
  }
}
