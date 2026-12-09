import { describe, expect, it } from "vitest";

import type { EngineId } from "@/lib/env";
import {
  generateWithFailover,
  jitterWait,
  MAX_PARSE_ATTEMPTS,
  MAX_RETRY_WAIT_MS,
  PARSE_RETRY_HINT,
  shouldFailOver,
} from "@/lib/engines/failover";
import { buildMockItinerary } from "@/lib/engines/mock";
import { EngineError, type EngineResult, type ItineraryChunk, type PlanEngine } from "@/lib/engines/types";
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

function resultFor(id: EngineId, demoMode = false): EngineResult {
  return {
    itinerary: buildMockItinerary(request),
    engineUsed: id,
    model: `${id}-model`,
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2, costMilliCents: 0 },
    demoMode,
  };
}

type Script = {
  /** Throws before any chunk when set. */
  preStream?: EngineError;
  /** Yields this many chunks, then throws `midStream` when set. */
  chunks?: number;
  midStream?: EngineError;
};

/** A fake engine that follows a script; records how many times it was called. */
function fakeEngine(id: EngineId, script: Script): PlanEngine & { calls: number } {
  const engine = {
    id,
    model: `${id}-model`,
    calls: 0,
    async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
      engine.calls += 1;
      if (script.preStream) throw script.preStream;
      for (let i = 0; i < (script.chunks ?? 0); i++) {
        yield { index: i, partial: { days: [buildMockItinerary(request).days[0]!] } };
      }
      if (script.midStream) throw script.midStream;
      return resultFor(id, id === "mock");
    },
  };
  return engine;
}

/** A fake engine that fails its first `failures` calls, then succeeds. */
function flakyEngine(
  id: EngineId,
  failures: number,
  error: () => EngineError,
): PlanEngine & { calls: number } {
  const engine = {
    id,
    model: `${id}-model`,
    calls: 0,
    async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
      engine.calls += 1;
      if (engine.calls <= failures) throw error();
      return resultFor(id, id === "mock");
    },
  };
  return engine;
}

const rateLimited = (engineId: EngineId, retryAfterMs?: number) =>
  new EngineError("rate_limited", "Rate limited (429)", { engineId, retryAfterMs });

const parseFailure = (engineId: EngineId) =>
  new EngineError(
    "invalid_request",
    "Model output failed the itinerary contract: No object generated: could not parse the response.",
    { engineId, retryable: true, parseFailure: true },
  );

const noSleep = async () => {};

describe("generateWithFailover", () => {
  it("advances to the next engine on a 429 before any chunk", async () => {
    const gemini = fakeEngine("gemini", { preStream: rateLimited("gemini") });
    const groq = fakeEngine("groq", { chunks: 1 });
    const failovers: EngineId[] = [];

    const result = await generateWithFailover([gemini, groq], request, {
      onFailover: (from) => failovers.push(from),
    });

    expect(result.engineUsed).toBe("groq");
    expect(gemini.calls).toBe(1);
    expect(groq.calls).toBe(1);
    expect(failovers).toEqual(["gemini"]);
  });

  it("advances on auth errors too", async () => {
    const gemini = fakeEngine("gemini", {
      preStream: new EngineError("auth", "Rejected credentials (401)", { engineId: "gemini" }),
    });
    const mock = fakeEngine("mock", {});

    const result = await generateWithFailover([gemini, mock], request);

    expect(result.engineUsed).toBe("mock");
    expect(result.demoMode).toBe(true);
  });

  it("exhausts the chain and returns the mock result with demoMode true", async () => {
    const gemini = fakeEngine("gemini", { preStream: rateLimited("gemini") });
    const groq = fakeEngine("groq", { preStream: rateLimited("groq") });
    const mock = fakeEngine("mock", {});

    const result = await generateWithFailover([gemini, groq, mock], request);

    expect(result.engineUsed).toBe("mock");
    expect(result.demoMode).toBe(true);
  });

  it("never switches engines after the first chunk has been forwarded", async () => {
    const gemini = fakeEngine("gemini", {
      chunks: 1,
      midStream: new EngineError("rate_limited", "Rate limited mid-stream", { engineId: "gemini" }),
    });
    const groq = fakeEngine("groq", {});
    const forwarded: number[] = [];

    await expect(
      generateWithFailover([gemini, groq], request, { onChunk: (chunk) => forwarded.push(chunk.index) }),
    ).rejects.toBeInstanceOf(EngineError);

    expect(forwarded).toEqual([0]);
    expect(groq.calls).toBe(0);
  });

  it("retries the same engine once on a parse failure before any chunk", async () => {
    const gemini = flakyEngine("gemini", 1, () => parseFailure("gemini"));
    const groq = fakeEngine("groq", {});
    const failovers: EngineId[] = [];

    const result = await generateWithFailover([gemini, groq], request, {
      onFailover: (from) => failovers.push(from),
    });

    expect(result.engineUsed).toBe("gemini");
    expect(gemini.calls).toBe(2);
    expect(groq.calls).toBe(0);
    expect(failovers).toEqual([]);
  });

  it("gives up after one retry when the output still does not parse", async () => {
    const gemini = flakyEngine("gemini", Number.POSITIVE_INFINITY, () => parseFailure("gemini"));
    const groq = fakeEngine("groq", {});

    await expect(generateWithFailover([gemini, groq], request)).rejects.toMatchObject({
      kind: "invalid_request",
      parseFailure: true,
    });

    expect(gemini.calls).toBe(MAX_PARSE_ATTEMPTS);
    expect(groq.calls).toBe(0);
  });

  it("retries the same engine on a parse failure after a day chunk was forwarded", async () => {
    let calls = 0;
    const gemini: PlanEngine = {
      id: "gemini",
      model: "gemini-model",
      async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
        calls += 1;
        yield { index: 0, partial: { days: [buildMockItinerary(request).days[0]!] } };
        if (calls === 1) throw parseFailure("gemini");
        return resultFor("gemini");
      },
    };
    const groq = fakeEngine("groq", {});
    const forwarded: number[] = [];

    const result = await generateWithFailover([gemini, groq], request, {
      onChunk: (chunk) => forwarded.push(chunk.index),
    });

    expect(result.engineUsed).toBe("gemini");
    expect(calls).toBe(2);
    // The retry restarts at index 0, which is how the client knows to replace the days.
    expect(forwarded).toEqual([0, 0]);
    expect(groq.calls).toBe(0);
  });

  it("gives up after one mid-stream parse retry instead of switching engines", async () => {
    const gemini = fakeEngine("gemini", { chunks: 1, midStream: parseFailure("gemini") });
    const groq = fakeEngine("groq", {});

    await expect(generateWithFailover([gemini, groq], request)).rejects.toMatchObject({
      parseFailure: true,
    });

    expect(gemini.calls).toBe(MAX_PARSE_ATTEMPTS);
    expect(groq.calls).toBe(0);
  });

  it("adds the parse hint to the repair notes of a parse retry", async () => {
    const seen: Array<string[] | undefined> = [];
    const flaky: PlanEngine = {
      id: "gemini",
      model: "gemini-model",
      async *generate(_request, options): AsyncGenerator<ItineraryChunk, EngineResult, void> {
        seen.push(options?.repairIssues);
        if (seen.length === 1) throw parseFailure("gemini");
        return resultFor("gemini");
      },
    };

    await generateWithFailover([flaky], request);

    expect(seen).toEqual([undefined, [PARSE_RETRY_HINT]]);
  });

  it("does not retry a provider rejection that is not a parse failure", async () => {
    const gemini = fakeEngine("gemini", {
      preStream: new EngineError("invalid_request", "Provider rejected the request (400)", {
        engineId: "gemini",
      }),
    });

    await expect(generateWithFailover([gemini], request)).rejects.toMatchObject({
      kind: "invalid_request",
    });
    expect(gemini.calls).toBe(1);
  });

  it("fails over on a provider 400 (bad key or model) before any chunk", async () => {
    const gemini = fakeEngine("gemini", {
      preStream: new EngineError("invalid_request", "Provider rejected the request (400)", {
        engineId: "gemini",
      }),
    });
    const groq = fakeEngine("groq", { chunks: 1 });

    const result = await generateWithFailover([gemini, groq], request);
    expect(result.engineUsed).toBe("groq");
    expect(gemini.calls).toBe(1);
  });

  it("does not fail over on a provider 400 after a chunk was forwarded", async () => {
    const gemini = fakeEngine("gemini", {
      chunks: 1,
      midStream: new EngineError("invalid_request", "Provider rejected the request (400)", {
        engineId: "gemini",
      }),
    });
    const groq = fakeEngine("groq", {});

    await expect(generateWithFailover([gemini, groq], request)).rejects.toMatchObject({
      kind: "invalid_request",
    });
    expect(groq.calls).toBe(0);
  });

  it("does not fail over when the request was aborted", async () => {
    const gemini = fakeEngine("gemini", {
      preStream: new EngineError("unknown", "Generation aborted", { engineId: "gemini", aborted: true }),
    });
    const groq = fakeEngine("groq", {});

    await expect(generateWithFailover([gemini, groq], request)).rejects.toMatchObject({ aborted: true });
    expect(groq.calls).toBe(0);
  });

  it("waits a short Retry-After (with jitter) before switching", async () => {
    const waits: number[] = [];
    const gemini = fakeEngine("gemini", { preStream: rateLimited("gemini", 1000) });
    const groq = fakeEngine("groq", {});

    await generateWithFailover([gemini, groq], request, {
      sleep: async (ms) => {
        waits.push(ms);
      },
      random: () => 0.5,
    });

    // random() = 0.5 gives a factor of exactly 1.0, so the wait equals Retry-After.
    expect(waits).toEqual([1000]);
  });

  it("switches immediately when Retry-After is longer than the cap", async () => {
    const waits: number[] = [];
    const gemini = fakeEngine("gemini", { preStream: rateLimited("gemini", MAX_RETRY_WAIT_MS + 1) });
    const groq = fakeEngine("groq", {});

    await generateWithFailover([gemini, groq], request, {
      sleep: async (ms) => {
        waits.push(ms);
      },
    });

    expect(waits).toEqual([]);
    expect(groq.calls).toBe(1);
  });

  it("forwards repair issues from a previous attempt to the engine", async () => {
    const seen: Array<string[] | undefined> = [];
    const engine: PlanEngine = {
      id: "mock",
      model: "mock-model",
      async *generate(_request, options): AsyncGenerator<ItineraryChunk, EngineResult, void> {
        seen.push(options?.repairIssues);
        return resultFor("mock", true);
      },
    };

    await generateWithFailover([engine], request, { repairIssues: ["days.0: too many activities"] });

    expect(seen).toEqual([["days.0: too many activities"]]);
  });

  it("throws when the chain is empty", async () => {
    await expect(generateWithFailover([], request)).rejects.toMatchObject({ kind: "unknown" });
  });

  it("uses noSleep helper without waiting on a plain 429", async () => {
    const gemini = fakeEngine("gemini", { preStream: rateLimited("gemini") });
    const mock = fakeEngine("mock", {});
    const result = await generateWithFailover([gemini, mock], request, { sleep: noSleep });
    expect(result.engineUsed).toBe("mock");
  });
});

describe("jitterWait", () => {
  it("keeps the wait within ±20% of the hint", () => {
    expect(jitterWait(1000, () => 0)).toBe(800);
    expect(jitterWait(1000, () => 0.5)).toBe(1000);
    expect(jitterWait(1000, () => 0.999)).toBeLessThanOrEqual(1200);
  });
});

describe("shouldFailOver", () => {
  it("is true for rate limits, auth and provider rejections, not parse failures", () => {
    expect(shouldFailOver(new EngineError("rate_limited", "x"))).toBe(true);
    expect(shouldFailOver(new EngineError("auth", "x"))).toBe(true);
    expect(shouldFailOver(new EngineError("invalid_request", "x"))).toBe(true);
    expect(shouldFailOver(new EngineError("invalid_request", "x", { parseFailure: true }))).toBe(
      false,
    );
    expect(shouldFailOver(new EngineError("unknown", "x"))).toBe(false);
  });
});
