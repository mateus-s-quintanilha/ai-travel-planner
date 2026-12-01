import { describe, expect, it } from "vitest";

import { drainEngine } from "@/lib/engines/types";
import { MockProvider, buildMockItinerary, hashRequest } from "@/lib/engines/mock";
import { Itinerary, TripRequest } from "@/lib/schemas/trip";

const baseRequest: TripRequest = {
  mode: "known",
  origin: { label: "London, UK" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 5, max: 7 },
  budget: { totalMinor: 150000, perPerson: false, strictness: "strict" },
  party: { type: "family", adults: 2, children: [{ age: 4 }] },
  pace: "balanced",
  interests: ["food"],
  dietary: ["vegetarian"],
};

describe("MockProvider", () => {
  it("is deterministic: the same request yields the same itinerary", () => {
    const a = buildMockItinerary(baseRequest);
    const b = buildMockItinerary(structuredClone(baseRequest));
    expect(b).toEqual(a);
    expect(hashRequest(baseRequest)).toBe(hashRequest(structuredClone(baseRequest)));
  });

  it("varies with the request, so different inputs do not share an itinerary", () => {
    const other = { ...baseRequest, interests: ["art"] };
    expect(hashRequest(other)).not.toBe(hashRequest(baseRequest));
  });

  it("produces a schema-valid itinerary with one day per requested day", () => {
    const itinerary = buildMockItinerary(baseRequest);
    expect(Itinerary.safeParse(itinerary).success).toBe(true);
    expect(itinerary.days).toHaveLength(baseRequest.durationDays.max);
  });

  it("recomputes costs and verdict through the budget math", () => {
    const itinerary = buildMockItinerary(baseRequest);
    const { totalMinor, flightsMinor, lodgingMinor, foodMinor, activitiesMinor, localTransportMinor } =
      itinerary.costBreakdown;
    expect(totalMinor).toBe(
      flightsMinor + lodgingMinor + foodMinor + activitiesMinor + localTransportMinor,
    );
    expect(typeof itinerary.budgetVerdict.fits).toBe("boolean");
  });

  it("streams one chunk per day and returns a demo-mode result", async () => {
    const engine = new MockProvider();
    const chunks: number[] = [];
    const result = await drainEngine(engine.generate(baseRequest), (chunk) => {
      chunks.push(chunk.index);
      expect(chunk.partial.days).toHaveLength(1);
    });

    expect(chunks).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(result.engineUsed).toBe("mock");
    expect(result.demoMode).toBe(true);
    expect(result.usage.costMilliCents).toBe(0);
    expect(Itinerary.safeParse(result.itinerary).success).toBe(true);
  });

  it("corrupts only the first N attempts, then recovers", async () => {
    const engine = new MockProvider({ corruptFirstAttempts: 1 });

    const first = await drainEngine(engine.generate(baseRequest));
    expect(Itinerary.safeParse(first.itinerary).success).toBe(false);

    const second = await drainEngine(engine.generate(baseRequest));
    expect(Itinerary.safeParse(second.itinerary).success).toBe(true);
  });

  it("stops streaming when the signal is aborted", async () => {
    const engine = new MockProvider();
    const controller = new AbortController();
    controller.abort();
    await expect(drainEngine(engine.generate(baseRequest, { signal: controller.signal }))).rejects.toThrow(
      "Generation aborted",
    );
  });
});
