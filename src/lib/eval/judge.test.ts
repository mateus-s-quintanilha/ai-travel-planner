import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import { createModelJudgeRun, judgeRunForModel } from "@/lib/eval/judge-model";
import { buildJudgePrompt, judgeItinerary, JudgeError, type JudgeRun } from "@/lib/eval/judge";
import { buildMockItinerary } from "@/lib/engines/mock";
import type { TripRequest } from "@/lib/schemas/trip";

const request: TripRequest = {
  mode: "known",
  origin: { label: "London, UK" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 3, max: 4 },
  budget: { totalMinor: 150000, perPerson: false, strictness: "strict" },
  party: { type: "couple", adults: 2, children: [] },
  pace: "balanced",
  interests: ["food"],
  dietary: [],
};

const itinerary = buildMockItinerary(request);

const validAnswer = {
  scores: {
    variety: { score: 8, rationale: "Good mix." },
    localExperience: { score: 9, rationale: "Local dishes." },
    scheduleFeasibility: { score: 10, rationale: "Hours fit." },
  },
  issues: [
    {
      severity: "minor",
      key: "variety",
      dayNumber: 2,
      description: "Two museums in one day.",
      fix: "Day 2: swap the second museum for a market visit.",
    },
  ],
};

describe("buildJudgePrompt", () => {
  it("includes the request JSON and the itinerary JSON", () => {
    const prompt = buildJudgePrompt(request, itinerary);
    expect(prompt).toContain(JSON.stringify(request));
    expect(prompt).toContain(JSON.stringify(itinerary));
  });
});

describe("judgeItinerary", () => {
  it("returns the three scores in fixed order and keeps the issues", async () => {
    const run: JudgeRun = async () => validAnswer;

    const verdict = await judgeItinerary({ request, itinerary }, run);

    expect(verdict.scores.map((entry) => [entry.key, entry.score])).toEqual([
      ["variety", 8],
      ["localExperience", 9],
      ["scheduleFeasibility", 10],
    ]);
    expect(verdict.issues).toEqual(validAnswer.issues);
  });

  it("rejects a score above 10 or a key outside the judge's three", async () => {
    const tooHigh: JudgeRun = async () => ({
      ...validAnswer,
      scores: { ...validAnswer.scores, variety: { score: 11, rationale: "Too good." } },
    });
    const wrongKey: JudgeRun = async () => ({
      ...validAnswer,
      issues: [
        {
          severity: "major",
          key: "budgetFit",
          description: "Over budget.",
          fix: "Lower the total.",
        },
      ],
    });

    await expect(judgeItinerary({ request, itinerary }, tooHigh)).rejects.toBeInstanceOf(JudgeError);
    await expect(judgeItinerary({ request, itinerary }, wrongKey)).rejects.toBeInstanceOf(JudgeError);
  });
});

describe("judgeRunForModel", () => {
  it("sends the judge prompt and returns the validated model object", async () => {
    let sentPrompt = "";
    const languageModel = new MockLanguageModelV4({
      doGenerate: async (options) => {
        sentPrompt = JSON.stringify(options.prompt);
        return {
          content: [{ type: "text", text: JSON.stringify(validAnswer) }],
          finishReason: { unified: "stop", raw: "stop" },
          usage: {
            inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 20, text: 20, reasoning: undefined },
          },
          warnings: [],
        };
      },
    });

    const output = await judgeRunForModel(languageModel)({ request, itinerary });

    expect(sentPrompt).toContain("plan judge");
    expect(sentPrompt).toContain("Lisbon");
    expect(output).toEqual(validAnswer);
  });
});

describe("createModelJudgeRun", () => {
  it("is undefined when only the demo engine is available", () => {
    expect(createModelJudgeRun({ LLM_PROVIDER_CHAIN: "gemini,groq,mock" })).toBeUndefined();
  });

  it("returns a runner when a provider key is set", () => {
    const run = createModelJudgeRun({ LLM_PROVIDER_CHAIN: "gemini,mock", GEMINI_API_KEY: "test-key" });
    expect(typeof run).toBe("function");
  });
});
