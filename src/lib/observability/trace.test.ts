import { describe, expect, it, vi } from "vitest";

import { EngineError, type EngineResult } from "@/lib/engines/types";
import {
  traceGeneration,
  type GenerationEnd,
  type GenerationParent,
} from "@/lib/observability/trace";

const successResult: EngineResult = {
  itinerary: {} as EngineResult["itinerary"],
  engineUsed: "mock",
  model: "deterministic-mock",
  usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30, costMilliCents: 5 },
  demoMode: true,
};

function fakeParent() {
  const ends: GenerationEnd[] = [];
  const generation = vi.fn();
  const parent: GenerationParent = {
    generation(body) {
      generation(body);
      return { end: (end: GenerationEnd) => void ends.push(end) };
    },
  };
  return { parent, generation, ends };
}

describe("traceGeneration", () => {
  it("records a successful attempt with tokens and cost", async () => {
    const { parent, generation, ends } = fakeParent();

    const result = await traceGeneration(
      { engineId: "mock", model: "deterministic-mock", parent },
      async () => successResult,
    );

    expect(result).toBe(successResult);
    expect(generation).toHaveBeenCalledWith(
      expect.objectContaining({ name: "generate:mock", model: "deterministic-mock" }),
    );
    expect(ends).toHaveLength(1);
    expect(ends[0].level).toBeUndefined();
    expect(ends[0].usage).toEqual({ input: 10, output: 20, total: 30 });
    expect(ends[0].metadata).toMatchObject({ outcome: "success", costMilliCents: 5 });
  });

  it("records a failed attempt as an error and rethrows the original error", async () => {
    const { parent, ends } = fakeParent();
    const failure = new EngineError("rate_limited", "Rate limited (429)", { engineId: "groq" });

    await expect(
      traceGeneration({ engineId: "groq", model: "m", parent }, async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(ends[0].level).toBe("ERROR");
    expect(ends[0].statusMessage).toBe("Rate limited (429)");
    expect(ends[0].metadata).toMatchObject({ outcome: "error", errorKind: "rate_limited" });
  });

  it("is a no-op without a parent (no Langfuse keys) and never throws", async () => {
    const result = await traceGeneration(
      { engineId: "mock", model: "deterministic-mock", parent: null },
      async () => successResult,
    );
    expect(result).toBe(successResult);

    await expect(
      traceGeneration({ engineId: "mock", model: "m" }, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });

  it("does not change the outcome when the tracer itself fails", async () => {
    const broken: GenerationParent = {
      generation() {
        throw new Error("tracer down");
      },
    };

    const result = await traceGeneration(
      { engineId: "mock", model: "m", parent: broken },
      async () => successResult,
    );
    expect(result).toBe(successResult);
  });
});
