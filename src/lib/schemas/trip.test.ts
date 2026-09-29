import { describe, expect, it } from "vitest";

import {
  Activity,
  DayPlan,
  EvaluationReport,
  Itinerary,
  TripRequest,
} from "@/lib/schemas/trip";

/**
 * Phase 0 smoke tests: the shared Zod schema is the single source of truth
 * for planner, evaluator, UI and eval harness — lock down its most important
 * invariants (money as integer cents, geo bounds, pace/activity caps).
 */

const validRequest = {
  mode: "known",
  origin: { label: "Lisbon, Portugal" },
  destination: { city: "Porto", country: "Portugal" },
  durationDays: { min: 3, max: 5 },
  dateRange: { earliest: "2026-10-10", latest: "2026-10-20" },
  budget: {
    totalMinor: 120000,
    perPerson: false,
    strictness: "flexible",
  },
  party: { type: "couple", adults: 2, children: [] },
  pace: "balanced",
  interests: ["food", "art nouveau"],
  dietary: ["vegetarian"],
} satisfies unknown;

describe("TripRequest", () => {
  it("accepts a valid known-destination request", () => {
    const parsed = TripRequest.parse(validRequest);
    expect(parsed.destination?.city).toBe("Porto");
    expect(parsed.pace).toBe("balanced"); // default applied
  });

  it("rejects non-integer money (locked decision #4)", () => {
    expect(
      TripRequest.safeParse({
        ...validRequest,
        budget: { ...validRequest.budget, totalMinor: 1200.5 },
      }).success,
    ).toBe(false);
  });

  it("rejects an out-of-range date pair usage via bounds", () => {
    expect(
      TripRequest.safeParse({
        ...validRequest,
        durationDays: { min: 0, max: 5 },
      }).success,
    ).toBe(false);
  });
});

const geo = { lat: 41.1496, lng: -8.6109 };

const activity = {
  name: "Livraria Lello",
  type: "sightseeing",
  geo,
  neighborhood: "Cedofeita",
  timeSlot: "morning",
  durationMin: 90,
  estCostMinor: 800,
  description: "Famous art nouveau bookshop.",
} as const;

const dayPlan = {
  dayNumber: 1,
  cluster: "Cedofeita",
  activities: [activity],
  meals: [
    {
      type: "lunch",
      suggestion: "Casa Guedes",
      dishToTry: "Pernil sandwich",
      priceBand: "€",
      geo,
    },
  ],
  walkingKmEstimate: 6.5,
} as const;

const itinerary = {
  revision: 0,
  destination: { city: "Porto", country: "Portugal", geo },
  title: "3 days of Porto",
  summary: "Riverside walks and port wine.",
  flights: [],
  lodging: [],
  days: [dayPlan],
  costBreakdown: {
    flightsMinor: 0,
    lodgingMinor: 0,
    foodMinor: 0,
    activitiesMinor: 0,
    localTransportMinor: 0,
    totalMinor: 0,
    currency: "EUR",
  },
  budgetVerdict: { fits: true, explanation: "Under budget." },
  practicalNotes: [],
} as const;

describe("Itinerary", () => {
  it("accepts a minimal valid itinerary", () => {
    const parsed = Itinerary.parse(itinerary);
    expect(parsed.revision).toBe(0);
    expect(parsed.days).toHaveLength(1);
  });

  it("enforces the 6-activity-per-day pace cap (locked decision #5)", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({
      ...activity,
      name: `Activity ${i}`,
    }));
    const seven = Array.from({ length: 7 }, (_, i) => ({
      ...activity,
      name: `Activity ${i}`,
    }));

    expect(DayPlan.safeParse({ ...dayPlan, activities: six }).success).toBe(
      true,
    );
    expect(DayPlan.safeParse({ ...dayPlan, activities: seven }).success).toBe(
      false,
    );
  });

  it("rejects out-of-bounds geo points", () => {
    expect(
      Activity.safeParse({
        ...activity,
        geo: { lat: 95, lng: -8.6109 },
      }).success,
    ).toBe(false);
  });
});

describe("EvaluationReport", () => {
  it("accepts a passing rubric report", () => {
    const report = EvaluationReport.parse({
      itineraryRevision: 0,
      scores: [
        { key: "geoClustering", score: 9, rationale: "One cluster per day." },
        { key: "budgetFit", score: 8.5, rationale: "Under budget." },
      ],
      overall: 8.75,
      passed: true,
      issues: [],
    });
    expect(report.passed).toBe(true);
  });

  it("rejects scores outside 0–10", () => {
    expect(
      EvaluationReport.safeParse({
        itineraryRevision: 0,
        scores: [{ key: "variety", score: 11, rationale: "too good" }],
        overall: 8,
        passed: true,
        issues: [],
      }).success,
    ).toBe(false);
  });
});
