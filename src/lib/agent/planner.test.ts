import { describe, expect, it } from "vitest";

import { EngineError, type EngineResult } from "@/lib/engines/types";
import { MockProvider, buildMockItinerary } from "@/lib/engines/mock";
import { MAX_REPAIR_ATTEMPTS, engineRunner, planItinerary, type RepairNote } from "@/lib/agent/planner";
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

function resultWith(itinerary: EngineResult["itinerary"]): EngineResult {
  return {
    itinerary,
    engineUsed: "mock",
    model: "deterministic-mock",
    usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30, costMilliCents: 0 },
    demoMode: true,
  };
}

/** A schema-invalid itinerary: a day with 7 activities breaks the cap of 6. */
function invalidItinerary() {
  const valid = buildMockItinerary(request);
  const [first, ...rest] = valid.days;
  const overfull = { ...first, activities: Array.from({ length: 7 }, () => first.activities[0]) };
  return { ...valid, days: [overfull, ...rest] };
}

describe("planItinerary", () => {
  it("returns a valid itinerary from the mock engine in one attempt", async () => {
    const planned = await planItinerary(request, engineRunner(new MockProvider()));

    expect(planned.attempts).toBe(1);
    expect(planned.engineUsed).toBe("mock");
    expect(planned.demoMode).toBe(true);
    expect(planned.itinerary.days).toHaveLength(request.durationDays.max);
  });

  it("recomputes costs after validation, overwriting totals from the model", async () => {
    const tampered = { ...buildMockItinerary(request) };
    tampered.costBreakdown = { ...tampered.costBreakdown, totalMinor: 1 };

    const planned = await planItinerary(request, async () => resultWith(tampered));

    const expected = buildMockItinerary(request).costBreakdown;
    expect(planned.itinerary.costBreakdown).toEqual(expected);
  });

  it("repairs a corrupted first output and reports the issues to the next attempt", async () => {
    const engine = new MockProvider({ corruptFirstAttempts: 1 });
    const notes: (RepairNote | undefined)[] = [];

    const planned = await planItinerary(request, async (req, repair) => {
      notes.push(repair);
      return engineRunner(engine)(req, repair);
    });

    expect(planned.attempts).toBe(2);
    expect(notes[0]).toBeUndefined();
    expect(notes[1]?.attempt).toBe(1);
    expect(notes[1]?.issues.some((issue) => issue.includes("activities"))).toBe(true);
  });

  it("sums usage over rejected and accepted attempts", async () => {
    let calls = 0;
    const run = async () => {
      calls += 1;
      const itinerary = calls === 1 ? invalidItinerary() : buildMockItinerary(request);
      return resultWith(itinerary);
    };

    const planned = await planItinerary(request, run);

    expect(planned.attempts).toBe(2);
    expect(planned.usage.inputTokens).toBe(20);
    expect(planned.usage.totalTokens).toBe(60);
  });

  it("throws after the repair budget is exhausted (three failures)", async () => {
    let calls = 0;
    const run = async () => {
      calls += 1;
      return resultWith(invalidItinerary());
    };

    const error = await planItinerary(request, run).catch((e: unknown) => e);

    expect(calls).toBe(MAX_REPAIR_ATTEMPTS + 1);
    expect(calls).toBe(3);
    expect(error).toBeInstanceOf(EngineError);
    expect((error as EngineError).kind).toBe("invalid_request");
    expect((error as EngineError).retryable).toBe(false);
  });

  it("does not repair engine failures, so failover can switch engines", async () => {
    let calls = 0;
    const run = async () => {
      calls += 1;
      throw new EngineError("rate_limited", "Rate limited (429)", { retryAfterMs: 1000 });
    };

    await expect(planItinerary(request, run)).rejects.toMatchObject({ kind: "rate_limited" });
    expect(calls).toBe(1);
  });
});
