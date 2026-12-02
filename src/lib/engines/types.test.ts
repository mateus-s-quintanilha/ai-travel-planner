import { describe, expect, it } from "vitest";

import {
  APICallError,
  JSONParseError,
  LoadAPIKeyError,
  NoObjectGeneratedError,
  RetryError,
  TypeValidationError,
} from "ai";

import { Itinerary, TripRequest } from "@/lib/schemas/trip";
import {
  EngineError,
  drainEngine,
  fromAiSdkError,
  headerValue,
  isEngineError,
  parseRetryAfter,
  type EngineResult,
  type ItineraryChunk,
  type PlanEngine,
} from "@/lib/engines/types";

/**
 * T003 tests: error mapping against synthetic AI SDK 7 errors, `Retry-After`
 * handling, and the streaming contract. No network, no keys, no Prisma.
 */

const now = Date.parse("2026-12-01T12:00:00.000Z");

function apiError(statusCode: number, headers?: Record<string, string>, isRetryable = false) {
  return new APICallError({
    message: `HTTP ${statusCode}`,
    url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent",
    requestBodyValues: {},
    statusCode,
    responseHeaders: headers,
    isRetryable,
  });
}

describe("fromAiSdkError", () => {
  it("maps 429 to rate_limited and reads Retry-After", () => {
    const err = fromAiSdkError(apiError(429, { "retry-after": "2" }), "gemini");

    expect(err.kind).toBe("rate_limited");
    expect(err.retryable).toBe(true);
    expect(err.retryAfterMs).toBe(2000);
    expect(err.statusCode).toBe(429);
    expect(err.engineId).toBe("gemini");
  });

  it("reads Retry-After regardless of header casing", () => {
    expect(fromAiSdkError(apiError(429, { "Retry-After": "30" })).retryAfterMs).toBe(30_000);
    expect(headerValue({ "Retry-After": "30" }, "retry-after")).toBe("30");
  });

  it("leaves retryAfterMs undefined when the header is absent", () => {
    const err = fromAiSdkError(apiError(429));
    expect(err.kind).toBe("rate_limited");
    expect(err.retryAfterMs).toBeUndefined();
  });

  it("maps 401 and 403 to non-retryable auth failures", () => {
    for (const status of [401, 403]) {
      const err = fromAiSdkError(apiError(status), "groq");
      expect(err.kind).toBe("auth");
      expect(err.retryable).toBe(false);
      expect(err.engineId).toBe("groq");
    }
  });

  it("maps non-transient 4xx to invalid_request", () => {
    const err = fromAiSdkError(apiError(400));
    expect(err.kind).toBe("invalid_request");
    expect(err.retryable).toBe(false);
    // A provider rejection is not a parse failure: failover must not re-run the engine.
    expect(err.parseFailure).toBe(false);
  });

  it("treats 408/409/425 as retryable invalid_request", () => {
    for (const status of [408, 409, 425]) {
      const err = fromAiSdkError(apiError(status));
      expect(err.kind).toBe("invalid_request");
      expect(err.retryable).toBe(true);
    }
  });

  it("maps 5xx to retryable unknown", () => {
    const err = fromAiSdkError(apiError(503, undefined, true));
    expect(err.kind).toBe("unknown");
    expect(err.retryable).toBe(true);
    expect(err.statusCode).toBe(503);
  });

  it("unwraps RetryError to the underlying provider failure", () => {
    const retry = new RetryError({
      message: "retries exhausted",
      reason: "maxRetriesExceeded",
      errors: [apiError(429, { "retry-after": "5" })],
    });

    const err = fromAiSdkError(retry, "gemini");
    expect(err.kind).toBe("rate_limited");
    expect(err.retryAfterMs).toBe(5000);
    expect(err.engineId).toBe("gemini");
  });

  it("flags an aborted RetryError as aborted", () => {
    const retry = new RetryError({ message: "aborted", reason: "abort", errors: [] });
    const err = fromAiSdkError(retry);

    expect(err.aborted).toBe(true);
    expect(err.kind).toBe("unknown");
  });

  it("maps a missing API key to auth", () => {
    const err = fromAiSdkError(new LoadAPIKeyError({ message: "GEMINI_API_KEY missing" }));
    expect(err.kind).toBe("auth");
    expect(err.retryable).toBe(false);
  });

  it("maps schema-validation failures to a retryable invalid_request", () => {
    const failures = [
      new NoObjectGeneratedError({
        message: "no object generated",
        text: '{"days": "nope"}',
        response: { id: "resp_1", timestamp: new Date(0), modelId: "gemini-2.5-flash" },
        usage: {
          inputTokens: 10,
          inputTokenDetails: { noCacheTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 },
          outputTokens: 5,
          outputTokenDetails: { textTokens: 5, reasoningTokens: 0 },
          totalTokens: 15,
        },
        finishReason: "stop",
      }),
      new TypeValidationError({ value: { days: "nope" }, cause: new Error("bad shape") }),
      new JSONParseError({ text: "{", cause: new Error("unexpected end") }),
    ];

    for (const failure of failures) {
      const err = fromAiSdkError(failure);
      expect(err.kind).toBe("invalid_request");
      expect(err.retryable).toBe(true);
      expect(err.parseFailure).toBe(true);
    }
  });

  it("treats AbortError as aborted and never retryable", () => {
    const abort = new Error("The operation was aborted");
    abort.name = "AbortError";

    const err = fromAiSdkError(abort);
    expect(err.aborted).toBe(true);
    expect(err.retryable).toBe(false);
  });

  it("passes EngineError through untouched, re-tagging only when asked", () => {
    const original = new EngineError("rate_limited", "slow down", { retryAfterMs: 1000 });

    expect(fromAiSdkError(original)).toBe(original);
    const tagged = fromAiSdkError(original, "groq");
    expect(tagged.engineId).toBe("groq");
    expect(tagged.retryAfterMs).toBe(1000);
  });

  it("never throws on unknown values", () => {
    for (const value of ["boom", null, undefined, 42, { weird: true }]) {
      const err = fromAiSdkError(value);
      expect(err.kind).toBe("unknown");
      expect(err).toBeInstanceOf(EngineError);
      expect(isEngineError(err)).toBe(true);
    }
  });

  it("defaults retryability per kind", () => {
    expect(new EngineError("rate_limited", "x").retryable).toBe(true);
    expect(new EngineError("auth", "x").retryable).toBe(false);
    expect(new EngineError("invalid_request", "x").retryable).toBe(false);
    expect(new EngineError("unknown", "x").retryable).toBe(false);
  });
});

describe("parseRetryAfter", () => {
  it("parses delta-seconds", () => {
    expect(parseRetryAfter("2", now)).toBe(2000);
    expect(parseRetryAfter(" 0.5 ", now)).toBe(500);
  });

  it("parses an HTTP-date relative to now", () => {
    expect(parseRetryAfter(new Date(now + 45_000).toUTCString(), now)).toBe(45_000);
  });

  it("clamps past HTTP-dates to zero", () => {
    expect(parseRetryAfter(new Date(now - 60_000).toUTCString(), now)).toBe(0);
  });

  it("returns undefined for absent or garbage values", () => {
    expect(parseRetryAfter(undefined, now)).toBeUndefined();
    expect(parseRetryAfter("   ", now)).toBeUndefined();
    expect(parseRetryAfter("soon", now)).toBeUndefined();
  });
});

// ---------- Streaming contract ----------

const request = TripRequest.parse({
  mode: "known",
  origin: { label: "Berlin, Germany" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 3, max: 3 },
  budget: { totalMinor: 150_000, perPerson: false, strictness: "strict" },
  party: { type: "solo", adults: 1 },
  pace: "balanced",
});

const itinerary = Itinerary.parse({
  destination: { city: "Lisbon", country: "Portugal", geo: { lat: 38.7223, lng: -9.1393 } },
  title: "3 days in Lisbon",
  summary: "Alfama, Baixa and Belém.",
  flights: [],
  lodging: [],
  days: [
    {
      dayNumber: 1,
      cluster: "Alfama",
      activities: [],
      meals: [],
      walkingKmEstimate: 3.5,
    },
  ],
  costBreakdown: {
    flightsMinor: 0,
    lodgingMinor: 0,
    foodMinor: 0,
    activitiesMinor: 0,
    localTransportMinor: 0,
    totalMinor: 0,
    currency: "EUR",
  },
  budgetVerdict: { fits: true, explanation: "Within budget." },
});

function fakeEngine(chunkCount: number): PlanEngine {
  return {
    id: "mock",
    model: "deterministic-mock",
    async *generate() {
      for (let index = 0; index < chunkCount; index += 1) {
        yield { index, partial: { title: "3 days in Lisbon", days: [] } } satisfies ItineraryChunk;
      }
      return {
        itinerary,
        engineUsed: "mock",
        model: "deterministic-mock",
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, costMilliCents: 0 },
        demoMode: true,
      };
    },
  };
}

describe("PlanEngine streaming contract", () => {
  it("drains chunks in order and returns the validated result", async () => {
    const seen: ItineraryChunk[] = [];
    const result = await drainEngine(fakeEngine(3).generate(request), (chunk) => seen.push(chunk));

    expect(seen.map((c) => c.index)).toEqual([0, 1, 2]);
    expect(result.itinerary.title).toBe("3 days in Lisbon");
    expect(result.engineUsed).toBe("mock");
    expect(result.demoMode).toBe(true);
  });

  it("supports an empty stream (no partials, still returns a result)", async () => {
    const result = await drainEngine(fakeEngine(0).generate(request));
    expect(result.itinerary.days).toHaveLength(1);
  });

  it("throws pre-stream failures before the first chunk (failover-safe)", async () => {
    const engine: PlanEngine = {
      id: "gemini",
      model: "gemini-2.5-flash",
      async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
        throw new EngineError("rate_limited", "slow down", { retryAfterMs: 1000 });
      },
    };

    let forwarded = 0;
    await expect(
      drainEngine(engine.generate(request), () => {
        forwarded += 1;
      }),
    ).rejects.toMatchObject({ kind: "rate_limited", retryAfterMs: 1000 });
    expect(forwarded).toBe(0);
  });
});
