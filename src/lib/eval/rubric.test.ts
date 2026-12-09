import { describe, expect, it } from "vitest";

import {
  budgetScore,
  dayWalkKm,
  distanceKm,
  evaluateDeterministic,
  meanHopKm,
  partyBudgetMinor,
} from "@/lib/eval/rubric";
import type { DayPlan, Itinerary, TripRequest } from "@/lib/schemas/trip";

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

function stop(name: string, timeSlot: DayPlan["activities"][number]["timeSlot"], lat: number, lng: number) {
  return {
    name,
    type: "sightseeing" as const,
    geo: { lat, lng },
    neighborhood: "Alfama",
    timeSlot,
    durationMin: 60,
    estCostMinor: 0,
    bookingRequired: false,
    kidFriendly: true,
    description: "A stop",
  };
}

function day(dayNumber: number, activities: DayPlan["activities"]): DayPlan {
  return {
    dayNumber,
    cluster: "Alfama",
    activities,
    meals: [],
    walkingKmEstimate: 1,
  };
}

function itinerary(days: DayPlan[], totalMinor: number): Itinerary {
  return {
    revision: 0,
    destination: { city: "Lisbon", country: "Portugal", geo: { lat: 38.7223, lng: -9.1393 } },
    title: "Lisbon",
    summary: "Two days",
    flights: [],
    lodging: [],
    days,
    costBreakdown: {
      flightsMinor: 0,
      lodgingMinor: 0,
      foodMinor: 0,
      activitiesMinor: 0,
      localTransportMinor: 0,
      totalMinor,
      currency: "EUR",
    },
    budgetVerdict: { fits: true, explanation: "Fits" },
    practicalNotes: [],
  };
}

describe("distanceKm", () => {
  it("measures London to Lisbon at about 1,585 km", () => {
    expect(Math.round(distanceKm({ lat: 51.5074, lng: -0.1278 }, { lat: 38.7223, lng: -9.1393 }))).toBe(1585);
  });
});

describe("dayWalkKm", () => {
  const near = [
    stop("A", "morning", 38.71, -9.13),
    stop("B", "afternoon", 38.712, -9.132),
    stop("C", "evening", 38.714, -9.134),
  ];

  it("does not depend on the order the model wrote the activities in", () => {
    const forward = dayWalkKm(day(1, near));
    const backward = dayWalkKm(day(1, [...near].reverse()));
    expect(forward).toBe(backward);
    expect(forward).toBeLessThan(1);
  });

  it("reports the mean hop between stops", () => {
    const spread = [stop("A", "morning", 38.71, -9.13), stop("B", "afternoon", 38.78, -9.13)];
    expect(meanHopKm(day(1, spread))).toBeGreaterThan(7);
  });
});

describe("evaluateDeterministic", () => {
  it("gives full marks to a compact day that matches the pace and the budget", () => {
    const verdict = evaluateDeterministic(
      itinerary([day(1, [stop("A", "morning", 38.71, -9.13), stop("B", "afternoon", 38.712, -9.132), stop("C", "evening", 38.714, -9.134)])], 140000),
      request,
    );

    expect(verdict.scores.map((score) => [score.key, score.score])).toEqual([
      ["geoClustering", 10],
      ["paceFit", 10],
      ["budgetFit", 10],
    ]);
    expect(verdict.issues).toEqual([]);
  });

  it("flags a zigzag day and names the two stops that break it", () => {
    const verdict = evaluateDeterministic(
      itinerary([day(1, [stop("Alfama viewpoint", "morning", 38.71, -9.13), stop("Belém tower", "afternoon", 38.69, -9.21)])], 140000),
      request,
    );

    expect(verdict.scores.find((score) => score.key === "geoClustering")?.score).toBeLessThan(5);
    const issue = verdict.issues.find((entry) => entry.key === "geoClustering");
    expect(issue?.severity).toBe("major");
    expect(issue?.fix).toContain("Alfama");
    expect(issue?.fix).toContain("Belém tower");
  });

  it("asks for more activities when a packed day is too light", () => {
    const verdict = evaluateDeterministic(
      itinerary([day(1, [stop("A", "morning", 38.71, -9.13), stop("B", "afternoon", 38.712, -9.132)])], 140000),
      { ...request, pace: "packed" },
    );

    expect(verdict.scores.find((score) => score.key === "paceFit")?.score).toBeLessThan(10);
    expect(verdict.issues.find((entry) => entry.key === "paceFit")?.fix).toMatch(/^Add 3 activities/);
  });

  it("flags an overrun of a strict budget as critical, with a fix that names the ceiling", () => {
    const verdict = evaluateDeterministic(
      itinerary([day(1, [stop("A", "morning", 38.71, -9.13), stop("B", "afternoon", 38.712, -9.132), stop("C", "evening", 38.714, -9.134)])], 200000),
      request,
    );

    const issue = verdict.issues.find((entry) => entry.key === "budgetFit");
    expect(issue?.severity).toBe("critical");
    expect(issue?.fix).toContain("€1,500");
  });
});

describe("budgetScore", () => {
  it("treats 85–100% as a hit for a strict budget and 85–110% for a flexible one", () => {
    expect(budgetScore(90000, 100000, "strict")).toBe(10);
    expect(budgetScore(90000, 100000, "flexible")).toBe(10);
    expect(budgetScore(110000, 100000, "strict")).toBeLessThan(10);
    expect(budgetScore(110000, 100000, "flexible")).toBe(10);
  });
});

describe("partyBudgetMinor", () => {
  it("multiplies a per-person budget by adults and children", () => {
    const perPerson = {
      ...request,
      budget: { totalMinor: 80000, perPerson: true, strictness: "strict" as const },
      party: { type: "family" as const, adults: 2, children: [{ age: 6 }] },
    };
    expect(partyBudgetMinor(perPerson)).toBe(240000);
    expect(partyBudgetMinor(request)).toBe(150000);
  });
});
