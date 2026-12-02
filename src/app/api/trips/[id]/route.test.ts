import { describe, expect, it } from "vitest";

import {
  handleGetTrip,
  type StoredTripRow,
  type TripReader,
} from "@/app/api/trips/[id]/route";

const createdAt = new Date("2026-12-02T10:15:00.000Z");

const requestJson = JSON.stringify({
  mode: "known",
  origin: { label: "Berlin, Germany" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 2, max: 2 },
  budget: { totalMinor: 150000, perPerson: false, strictness: "strict" },
  party: { type: "couple", adults: 2, children: [] },
  pace: "balanced",
  interests: ["food"],
  dietary: [],
});

// Deliberately includes a field the route must not "fix": it is served verbatim.
const itineraryJson = JSON.stringify({
  destination: { city: "Lisbon", country: "Portugal" },
  days: [],
  costBreakdown: { totalMinor: 149900, byCategory: {} },
  budgetVerdict: { withinBudget: true, note: "stored note" },
});

const row: StoredTripRow = {
  id: "trip_abc",
  requestJson,
  itineraryJson,
  engineUsed: "gemini",
  generationCostMilliCents: 4821,
  supersedesId: null,
  createdAt,
};

function reader(found: StoredTripRow | null | (() => never)): TripReader {
  return {
    async findById() {
      if (typeof found === "function") return found();
      return found;
    },
  };
}

describe("GET /api/trips/[id]", () => {
  it("returns the stored trip verbatim with provenance", async () => {
    const response = await handleGetTrip("trip_abc", { store: reader(row) });

    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      id: "trip_abc",
      engineUsed: "gemini",
      generationCostMilliCents: 4821,
      supersedesId: null,
      createdAt: createdAt.toISOString(),
    });
    expect(JSON.stringify(body.itinerary)).toBe(itineraryJson);
    expect(JSON.stringify(body.request)).toBe(requestJson);
  });

  it("returns 404 for an unknown id", async () => {
    const response = await handleGetTrip("nope", { store: reader(null) });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: "not_found" });
  });

  it("returns 404 for a trip whose itinerary never landed", async () => {
    const response = await handleGetTrip("trip_abc", {
      store: reader({ ...row, itineraryJson: null, engineUsed: null, generationCostMilliCents: null }),
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: "not_ready" });
  });

  it("returns 500 when the store fails", async () => {
    const response = await handleGetTrip("trip_abc", {
      store: reader(() => {
        throw new Error("database is down");
      }),
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: "internal_error" });
  });

  it("returns 500 when the stored payload is corrupt", async () => {
    const response = await handleGetTrip("trip_abc", {
      store: reader({ ...row, itineraryJson: "{not json" }),
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: "internal_error" });
  });

  it("does not expose the raw status or user id columns", async () => {
    const response = await handleGetTrip("trip_abc", { store: reader(row) });
    const body = (await response.json()) as Record<string, unknown>;

    expect(Object.keys(body).sort()).toEqual([
      "createdAt",
      "engineUsed",
      "generationCostMilliCents",
      "id",
      "itinerary",
      "request",
      "supersedesId",
    ]);
  });
});
