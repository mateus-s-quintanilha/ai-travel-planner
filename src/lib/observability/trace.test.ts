import { describe, expect, it, vi } from "vitest";

import {
  EngineError,
  type EngineResult,
  type ItineraryChunk,
  type PlanEngine,
} from "@/lib/engines/types";
import {
  traceGeneration,
  tracedEngine,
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

describe("tracedEngine", () => {
  it("forwards chunks and results, recording one span per engine attempt", async () => {
    const { parent, generation, ends } = fakeParent();
    const engine: PlanEngine = {
      id: "mock",
      model: "deterministic-mock",
      async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
        yield { index: 0, partial: { days: [] } };
        return successResult;
      },
    };

    const chunks: ItineraryChunk[] = [];
    const stream = tracedEngine(engine, parent).generate({} as never);
    let step = await stream.next();
    while (!step.done) {
      chunks.push(step.value);
      step = await stream.next();
    }

    expect(chunks).toHaveLength(1);
    expect(step.value).toBe(successResult);
    expect(generation).toHaveBeenCalledWith(expect.objectContaining({ name: "generate:mock" }));
    expect(ends[0].usage).toEqual({ input: 10, output: 20, total: 30 });
  });

  it("records the failure kind and rethrows unchanged", async () => {
    const { parent, ends } = fakeParent();
    const failure = new EngineError("rate_limited", "Rate limited (429)", { engineId: "gemini" });
    const engine: PlanEngine = {
      id: "gemini",
      model: "gemini-2.5-flash",
      // eslint-disable-next-line require-yield
      async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
        throw failure;
      },
    };

    await expect(tracedEngine(engine, parent).generate({} as never).next()).rejects.toBe(failure);
    expect(ends[0]).toMatchObject({ level: "ERROR", metadata: { errorKind: "rate_limited" } });
  });

  it("returns the engine untouched when tracing is off", () => {
    const engine = { id: "mock", model: "m" } as PlanEngine;
    expect(tracedEngine(engine, null)).toBe(engine);
  });
});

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
