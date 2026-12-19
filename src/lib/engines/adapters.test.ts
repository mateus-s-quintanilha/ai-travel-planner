import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import {
  buildPlannerPrompt,
  AiSdkEngine,
  costMilliCentsFor,
  streamItinerary,
} from "@/lib/engines/ai-sdk";
import { createGeminiEngine } from "@/lib/engines/gemini";
import { createGroqEngine } from "@/lib/engines/groq";
import { buildMockItinerary } from "@/lib/engines/mock";
import { drainEngine, EngineError } from "@/lib/engines/types";
import { buildEngineRegistry, DEFAULT_ENGINE_FACTORIES } from "@/lib/engines/registry";
import type { TripRequest } from "@/lib/schemas/trip";

const request: TripRequest = {
  mode: "known",
  origin: { label: "London, UK" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 2, max: 2 },
  budget: { totalMinor: 150000, perPerson: false, strictness: "strict" },
  party: { type: "couple", adults: 2, children: [] },
  pace: "balanced",
  interests: [],
  dietary: [],
};

const resolved = { id: "gemini" as const, model: "gemini-2.5-flash", hasApiKey: true };

/** Fake language model that streams the mock itinerary as JSON text. */
function fakeModel(text: string) {
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "t1" },
          { type: "text-delta", id: "t1", delta: text },
          { type: "text-end", id: "t1" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: "stop" },
            usage: {
              inputTokens: { total: 11, noCache: 11, cacheRead: undefined, cacheWrite: undefined },
              outputTokens: { total: 22, text: 22, reasoning: undefined },
            },
          },
        ],
      }),
    }),
  });
}

describe("buildPlannerPrompt", () => {
  it("includes the request JSON and no repair section on the first attempt", () => {
    const prompt = buildPlannerPrompt(request, []);
    expect(prompt).toContain(JSON.stringify(request));
    expect(prompt).not.toContain("failed validation");
  });

  it("feeds repair issues back to the model as a bulleted list", () => {
    const prompt = buildPlannerPrompt(request, ["days.0.activities: Too big"]);
    expect(prompt).toContain("Your previous answer had problems.");
    expect(prompt).toContain("- days.0.activities: Too big");
  });
});

describe("costMilliCentsFor", () => {
  it("is zero for the free-tier Gemini model", () => {
    expect(costMilliCentsFor("gemini", "gemini-3.5-flash-lite", 1_000_000, 1_000_000)).toBe(0);
  });

  it("prices Groq gpt-oss-120b at $0.33 input and $0.71 output per 1M tokens", () => {
    // $0.33 + $0.71 = $1.04 => 104,000 milli-cents (1 milli-cent = 1/100,000 USD).
    expect(costMilliCentsFor("groq", "openai/gpt-oss-120b", 1_000_000, 1_000_000)).toBe(104_000);
  });

  it("returns zero for models without a billed price", () => {
    expect(costMilliCentsFor("groq", "unknown-model", 5000, 5000)).toBe(0);
  });
});

describe("AiSdkEngine", () => {
  it("streams completed days and returns a validated, non-demo result", async () => {
    const itinerary = buildMockItinerary(request);
    const engine = new AiSdkEngine(
      { id: "gemini", model: "test-model", languageModel: fakeModel(JSON.stringify(itinerary)) },
      buildPlannerPrompt,
    );

    const indexes: number[] = [];
    const result = await drainEngine(engine.generate(request), (chunk) => indexes.push(chunk.index));

    expect(indexes).toEqual([0, 1]);
    expect(result.engineUsed).toBe("gemini");
    expect(result.model).toBe("test-model");
    expect(result.demoMode).toBe(false);
    expect(result.usage.totalTokens).toBe(33);
    expect(result.itinerary.days).toHaveLength(2);
  });

  it("passes repair issues from GenerateOptions into the prompt sent to the model", async () => {
    let sentPrompt = "";
    const languageModel = new MockLanguageModelV4({
      doStream: async (options) => {
        sentPrompt = JSON.stringify(options.prompt);
        return {
          stream: simulateReadableStream({
            chunks: [
              { type: "text-start", id: "t1" },
              { type: "text-delta", id: "t1", delta: JSON.stringify(buildMockItinerary(request)) },
              { type: "text-end", id: "t1" },
              {
                type: "finish",
                finishReason: { unified: "stop", raw: "stop" },
                usage: {
                  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
                  outputTokens: { total: 1, text: 1, reasoning: undefined },
                },
              },
            ],
          }),
        };
      },
    });
    const engine = new AiSdkEngine({ id: "gemini", model: "m", languageModel }, buildPlannerPrompt);

    await drainEngine(engine.generate(request, { repairIssues: ["days.0: Too many activities"] }));

    expect(sentPrompt).toContain("Too many activities");
  });

  it("maps a pre-stream provider failure to an EngineError before any chunk", async () => {
    const languageModel = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error("boom");
      },
    });

    const iterator = streamItinerary(
      { id: "groq", model: "m", languageModel },
      request,
      buildPlannerPrompt,
    );
    const error = await iterator.next().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(EngineError);
    expect((error as EngineError).engineId).toBe("groq");
  });
});

describe("provider factories", () => {
  it("builds a Gemini engine with the resolved model id", () => {
    const engine = createGeminiEngine(resolved, "test-key");
    expect(engine.id).toBe("gemini");
    expect(engine.model).toBe("gemini-2.5-flash");
  });

  it("builds a Groq engine with the resolved model id", () => {
    const engine = createGroqEngine(
      { id: "groq", model: "openai/gpt-oss-120b", hasApiKey: true },
      "test-key",
    );
    expect(engine.id).toBe("groq");
    expect(engine.model).toBe("openai/gpt-oss-120b");
  });
});

describe("registry with real factories", () => {
  it("constructs gemini and groq when their keys are set, mock last", () => {
    const registry = buildEngineRegistry(
      { LLM_PROVIDER_CHAIN: "groq,gemini,mock", GEMINI_API_KEY: "g", GROQ_API_KEY: "k" },
      DEFAULT_ENGINE_FACTORIES,
    );
    expect(registry.engines.map((engine) => engine.id)).toEqual(["groq", "gemini", "mock"]);
    expect(registry.warnings).toEqual([]);
  });

  it("skips keyed engines without keys, leaving the mock as the only engine", () => {
    const registry = buildEngineRegistry({ LLM_PROVIDER_CHAIN: "gemini,groq,mock" }, DEFAULT_ENGINE_FACTORIES);
    expect(registry.engines.map((engine) => engine.id)).toEqual(["mock"]);
  });
});
