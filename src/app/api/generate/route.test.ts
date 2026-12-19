import { describe, expect, it, vi } from "vitest";

import { handleGenerate, type GenerateEvent, type TripStore } from "@/app/api/generate/route";
import { recomputeCostBreakdown } from "@/lib/budget/math";
import type { EngineId } from "@/lib/env";
import type { JudgeRun } from "@/lib/eval/judge";
import { buildMockItinerary, MockProvider } from "@/lib/engines/mock";
import {
  EngineError,
  type EngineResult,
  type ItineraryChunk,
  type PlanEngine,
} from "@/lib/engines/types";
import type { TripRequest } from "@/lib/schemas/trip";

const request: TripRequest = {
  mode: "known",
  origin: { label: "Berlin, Germany" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 2, max: 2 },
  budget: { totalMinor: 150000, perPerson: false, strictness: "strict" },
  party: { type: "couple", adults: 2, children: [] },
  pace: "balanced",
  interests: ["food"],
  dietary: [],
};

const validBody = {
  mode: "known",
  origin: { label: "Berlin, Germany" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 2, max: 2 },
  budget: { totalMinor: 150000, perPerson: false, strictness: "strict" },
  party: { type: "couple", adults: 2, children: [] },
  pace: "balanced",
  interests: ["food"],
  dietary: [],
};

function memoryStore(): TripStore & { trips: Map<string, Record<string, unknown>> } {
  const trips = new Map<string, Record<string, unknown>>();
  let counter = 0;
  return {
    trips,
    async start({ requestJson }) {
      const id = `trip_${++counter}`;
      trips.set(id, { requestJson, status: "planning" });
      return id;
    },
    async complete(id, input) {
      trips.set(id, { ...trips.get(id), ...input, status: "completed" });
    },
    async fail(id) {
      trips.set(id, { ...trips.get(id), status: "failed" });
    },
  };
}

async function readEvents(response: Response): Promise<GenerateEvent[]> {
  const text = await response.text();
  return text
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as GenerateEvent);
}

function resultFor(id: EngineId): EngineResult {
  return {
    itinerary: buildMockItinerary(request),
    engineUsed: id,
    model: `${id}-model`,
    usage: { inputTokens: 3, outputTokens: 4, totalTokens: 7, costMilliCents: 12 },
    demoMode: id === "mock",
  };
}

function scriptedEngine(
  id: EngineId,
  script: { preStream?: EngineError; chunks?: number; midStream?: EngineError },
): PlanEngine {
  return {
    id,
    model: `${id}-model`,
    async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
      if (script.preStream) throw script.preStream;
      for (let i = 0; i < (script.chunks ?? 0); i++) {
        yield { index: i, partial: { days: [buildMockItinerary(request).days[0]!] } };
      }
      if (script.midStream) throw script.midStream;
      return resultFor(id);
    },
  };
}

describe("POST /api/generate", () => {
  it("rejects an invalid body with 400 and the Zod issues", async () => {
    const store = memoryStore();
    const response = await handleGenerate(
      { mode: "known", durationDays: { min: 2, max: 2 } },
      undefined,
      { engines: [new MockProvider()], store, parent: null },
    );

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string; issues: Array<{ path: string[] }> };
    expect(body.error).toBe("invalid_request");
    expect(body.issues.length).toBeGreaterThan(0);
    expect(store.trips.size).toBe(0);
  });

  it("rejects a malformed JSON body with 400", async () => {
    const response = await handleGenerate(undefined, undefined, {
      engines: [new MockProvider()],
      store: memoryStore(),
      parent: null,
    });
    expect(response.status).toBe(400);
  });

  it("streams meta → partial(s) → done from the mock engine and persists the trip", async () => {
    const store = memoryStore();

    const response = await handleGenerate(validBody, undefined, {
      engines: [new MockProvider()],
      store,
      parent: null,
      flush: async () => {},
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");

    const events = await readEvents(response);
    expect(events[0]).toEqual({ type: "meta", engineChain: ["mock"] });
    expect(events.some((event) => event.type === "partial")).toBe(true);

    const done = events.at(-1);
    expect(done).toMatchObject({ type: "done", engine: "mock", demoMode: true, costMilliCents: 0 });
    expect(done && "tripId" in done ? done.tripId : "").toMatch(/^trip_/);

    const stored = store.trips.get((done as { tripId: string }).tripId);
    expect(stored).toMatchObject({ status: "completed", engineUsed: "mock", generationCostMilliCents: 0 });
    expect(typeof stored?.itineraryJson).toBe("string");
    expect(JSON.parse(String(stored?.itineraryJson))).toMatchObject({ budgetVerdict: expect.any(Object) });
  });

  it("closes the stream with the validated plan, including the server-computed totals", async () => {
    const response = await handleGenerate(validBody, undefined, {
      engines: [new MockProvider()],
      store: memoryStore(),
      parent: null,
      flush: async () => {},
    });

    const events = await readEvents(response);
    const partials = events.filter((event) => event.type === "partial");
    const finalPartial = partials.at(-1);

    // The last partial is the whole validated itinerary, not another day-sized chunk:
    // it carries the recomputed breakdown and verdict, and it precedes `done`.
    expect(events.indexOf(finalPartial!)).toBe(events.length - 2);
    expect(finalPartial).toMatchObject({
      type: "partial",
      data: {
        title: expect.any(String),
        days: expect.any(Array),
        costBreakdown: {
          totalMinor: expect.any(Number),
          currency: "EUR",
        },
        budgetVerdict: expect.any(Object),
      },
    });
  });

  it("sends every day received so far in each partial frame", async () => {
    const response = await handleGenerate(validBody, undefined, {
      engines: [new MockProvider()],
      store: memoryStore(),
      parent: null,
      flush: async () => {},
    });

    const events = await readEvents(response);
    const dayCounts = events
      .filter((event) => event.type === "partial")
      .map((event) => (event.data as { days?: unknown[] }).days?.length ?? 0)
      .slice(0, -1); // the last partial is the finished itinerary, not a streamed day

    // The mock request lasts two days: each frame carries the plan so far, not one day.
    expect(dayCounts).toEqual([1, 2]);
  });

  it("runs on the mock engine with demoMode true when no provider keys are configured", async () => {
    const response = await handleGenerate(validBody, undefined, {
      env: {},
      store: memoryStore(),
      parent: null,
      flush: async () => {},
    });

    const events = await readEvents(response);
    expect(events[0]).toEqual({ type: "meta", engineChain: ["mock"] });
    expect(events.at(-1)).toMatchObject({ type: "done", engine: "mock", demoMode: true });
  });

  it("switches engines silently when the first one is rate limited", async () => {
    const gemini = scriptedEngine("gemini", {
      preStream: new EngineError("rate_limited", "Rate limited (429)", { engineId: "gemini" }),
    });
    const mock = new MockProvider();
    const store = memoryStore();

    const response = await handleGenerate(validBody, undefined, {
      engines: [gemini, mock],
      store,
      parent: null,
      flush: async () => {},
      judgeRun: null,
    });

    const events = await readEvents(response);
    expect(events[0]).toEqual({ type: "meta", engineChain: ["gemini", "mock"] });
    expect(events.at(-1)).toMatchObject({ type: "done", engine: "mock", demoMode: true });
    expect(events.some((event) => event.type === "error")).toBe(false);
  });

  it("retries the same engine once on a parse failure before any chunk", async () => {
    let attempts = 0;
    const flaky: PlanEngine = {
      id: "gemini",
      model: "gemini-model",
      async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
        attempts += 1;
        if (attempts === 1) {
          throw new EngineError("invalid_request", "Model output failed the itinerary contract", {
            engineId: "gemini",
            retryable: true,
            parseFailure: true,
          });
        }
        return resultFor("gemini");
      },
    };
    const store = memoryStore();

    const response = await handleGenerate(validBody, undefined, {
      engines: [flaky],
      store,
      parent: null,
      flush: async () => {},
      judgeRun: null,
    });

    const events = await readEvents(response);
    expect(attempts).toBe(2);
    expect(events[0]).toEqual({ type: "meta", engineChain: ["gemini"] });
    expect(events.at(-1)).toMatchObject({ type: "done", engine: "gemini", demoMode: false });
    expect(events.some((event) => event.type === "error")).toBe(false);
  });

  it("recovers when the same engine's retry succeeds after a day already reached the client", async () => {
    let calls = 0;
    const flaky: PlanEngine = {
      id: "gemini",
      model: "gemini-model",
      async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
        calls += 1;
        const itinerary = buildMockItinerary(request);
        yield { index: 0, partial: { days: [itinerary.days[0]!] } };
        if (calls === 1) {
          throw new EngineError("invalid_request", "No object generated", {
            engineId: "gemini",
            retryable: true,
            parseFailure: true,
          });
        }
        return { ...resultFor("gemini"), itinerary };
      },
    };
    const store = memoryStore();

    const response = await handleGenerate(validBody, undefined, {
      engines: [flaky],
      store,
      parent: null,
      flush: async () => {},
      judgeRun: null,
    });

    const events = await readEvents(response);
    const dayCounts = events
      .filter((event) => event.type === "partial")
      .map((event) => (event.data as { days?: unknown[] }).days?.length ?? 0);

    // The retry restarts the day list (1) and the finished plan replaces it (2).
    expect(dayCounts).toEqual([1, 1, 2]);
    expect(calls).toBe(2);
    expect(events.at(-1)).toMatchObject({ type: "done", engine: "gemini", demoMode: false });
    expect(events.some((event) => event.type === "error")).toBe(false);
  });

  it("emits midstream_interrupted and marks the trip failed when the stream breaks after a chunk", async () => {
    const gemini = scriptedEngine("gemini", {
      chunks: 1,
      midStream: new EngineError("rate_limited", "Rate limited mid-stream", { engineId: "gemini" }),
    });
    const mock = new MockProvider();
    const store = memoryStore();

    const response = await handleGenerate(validBody, undefined, {
      engines: [gemini, mock],
      store,
      parent: null,
      flush: async () => {},
      judgeRun: null,
    });

    const events = await readEvents(response);
    expect(events.at(-1)).toEqual({
      type: "error",
      code: "midstream_interrupted",
      message: "Rate limited mid-stream",
    });
    expect(events.some((event) => event.type === "done")).toBe(false);
    expect([...store.trips.values()].every((trip) => trip.status === "failed")).toBe(true);
  });

  it("emits validation_failed when the contract is never satisfied", async () => {
    const broken: PlanEngine = {
      id: "gemini",
      model: "gemini-model",
      async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
        return { ...resultFor("gemini"), itinerary: { days: [] } as unknown as EngineResult["itinerary"] };
      },
    };
    const store = memoryStore();

    const response = await handleGenerate(validBody, undefined, {
      engines: [broken],
      store,
      parent: null,
      flush: async () => {},
      judgeRun: null,
    });

    const events = await readEvents(response);
    expect(events.at(-1)).toMatchObject({ type: "error", code: "validation_failed" });
    expect([...store.trips.values()].every((trip) => trip.status === "failed")).toBe(true);
  });

  it("revises the plan when the judge scores it below the pass mark", async () => {
    // Budget matches the mock plan total, so the deterministic checks all score 10.
    const mockTotal = recomputeCostBreakdown(buildMockItinerary(request), request).totalMinor;
    const body = { ...validBody, budget: { ...validBody.budget, totalMinor: mockTotal } };
    let engineCalls = 0;
    const repairs: (string[] | undefined)[] = [];
    const engine: PlanEngine = {
      id: "gemini",
      model: "gemini-model",
      async *generate(_request, options): AsyncGenerator<ItineraryChunk, EngineResult, void> {
        engineCalls += 1;
        repairs.push(options?.repairIssues);
        const itinerary = { ...buildMockItinerary(request), title: `Plan v${engineCalls}` };
        yield { index: 0, partial: { days: [itinerary.days[0]!] } };
        return { ...resultFor("gemini"), itinerary };
      },
    };
    const answer = (low: boolean) => ({
      scores: {
        variety: { score: low ? 2 : 10, rationale: "Variety." },
        localExperience: { score: low ? 5 : 10, rationale: "Local." },
        scheduleFeasibility: { score: low ? 5 : 10, rationale: "Schedule." },
      },
      issues: low
        ? [
            {
              severity: "major",
              key: "variety",
              dayNumber: 1,
              description: "Two museums in one day.",
              fix: "Day 1: swap the second museum for a market visit.",
            },
          ]
        : [],
    });
    let judgeCalls = 0;
    const judgeRun: JudgeRun = async () => {
      judgeCalls += 1;
      return answer(judgeCalls === 1);
    };
    const store = memoryStore();

    const response = await handleGenerate(body, undefined, {
      engines: [engine],
      store,
      parent: null,
      flush: async () => {},
      judgeRun,
    });

    const events = await readEvents(response);
    expect(engineCalls).toBe(2);
    expect(judgeCalls).toBe(2);
    expect(repairs[0]).toBeUndefined();
    expect(repairs[1]?.join("\n")).toContain("swap the second museum");
    expect(events.some((event) => event.type === "error")).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: "done", engine: "gemini", demoMode: false });

    const done = events.at(-1) as { tripId: string };
    const stored = store.trips.get(done.tripId);
    expect(stored?.status).toBe("completed");
    expect(JSON.parse(String(stored?.itineraryJson))).toMatchObject({
      title: "Plan v2",
      revision: 1,
    });
    // The final partial carries the revised plan, not the first one.
    const finalPartial = events.filter((event) => event.type === "partial").at(-1);
    expect(finalPartial).toMatchObject({ data: { title: "Plan v2", revision: 1 } });
  });

  it("keeps the plan and completes the trip when the judge fails", async () => {
    const store = memoryStore();
    const judgeRun: JudgeRun = async () => {
      throw new Error("judge is down");
    };

    const response = await handleGenerate(validBody, undefined, {
      engines: [scriptedEngine("gemini", { chunks: 1 })],
      store,
      parent: null,
      flush: async () => {},
      judgeRun,
    });

    const events = await readEvents(response);
    expect(events.at(-1)).toMatchObject({ type: "done", engine: "gemini", demoMode: false });
    expect(events.some((event) => event.type === "error")).toBe(false);
    expect([...store.trips.values()][0]).toMatchObject({ status: "completed" });
  });

  it("does not call the judge when the mock engine serves the request", async () => {
    let judgeCalls = 0;
    const judgeRun: JudgeRun = async () => {
      judgeCalls += 1;
      return {};
    };

    const response = await handleGenerate(validBody, undefined, {
      engines: [new MockProvider()],
      store: memoryStore(),
      parent: null,
      flush: async () => {},
      judgeRun,
    });

    const events = await readEvents(response);
    expect(judgeCalls).toBe(0);
    expect(events.at(-1)).toMatchObject({ type: "done", engine: "mock", demoMode: true });
  });

  it("flushes traces once the stream ends", async () => {
    const flush = vi.fn(async () => {});
    const response = await handleGenerate(validBody, undefined, {
      engines: [new MockProvider()],
      store: memoryStore(),
      parent: null,
      flush,
    });
    await response.text(); // draining the body is what runs the stream
    expect(flush).toHaveBeenCalledTimes(1);
  });
});
