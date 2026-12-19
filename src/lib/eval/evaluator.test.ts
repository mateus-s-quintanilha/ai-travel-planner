import { describe, expect, it } from "vitest";

import { evaluateItinerary, overallScore, PASS_THRESHOLD } from "@/lib/eval/evaluator";
import { JudgeError, type JudgeRun } from "@/lib/eval/judge";
import type { DayPlan, Itinerary, TripRequest } from "@/lib/schemas/trip";

const request: TripRequest = {
  mode: "known",
  origin: { label: "London, UK" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 1, max: 1 },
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

/** A day that passes all three deterministic checks: one cluster, three stops. */
function goodDay(): DayPlan {
  return {
    dayNumber: 1,
    cluster: "Alfama",
    activities: [
      stop("A", "morning", 38.71, -9.13),
      stop("B", "afternoon", 38.712, -9.132),
      stop("C", "evening", 38.714, -9.134),
    ],
    meals: [],
    walkingKmEstimate: 1,
  };
}

function itinerary(revision = 0, days: DayPlan[] = [goodDay()]): Itinerary {
  return {
    revision,
    destination: { city: "Lisbon", country: "Portugal", geo: { lat: 38.7223, lng: -9.1393 } },
    title: "Lisbon",
    summary: "One day",
    flights: [],
    lodging: [],
    days,
    costBreakdown: {
      flightsMinor: 0,
      lodgingMinor: 0,
      foodMinor: 0,
      activitiesMinor: 0,
      localTransportMinor: 0,
      totalMinor: 140000,
      currency: "EUR",
    },
    budgetVerdict: { fits: true, explanation: "Fits" },
    practicalNotes: [],
  };
}

type JudgeKeyName = "variety" | "localExperience" | "scheduleFeasibility";

function answer(overrides: { scores?: Partial<Record<JudgeKeyName, number>>; issues?: unknown[] } = {}) {
  const scores: Record<JudgeKeyName, number> = {
    variety: 10,
    localExperience: 10,
    scheduleFeasibility: 10,
    ...overrides.scores,
  };
  return {
    scores: {
      variety: { score: scores.variety, rationale: "Activities vary." },
      localExperience: { score: scores.localExperience, rationale: "Locals eat here." },
      scheduleFeasibility: { score: scores.scheduleFeasibility, rationale: "Hours fit." },
    },
    issues: overrides.issues ?? [],
  };
}

describe("evaluateItinerary", () => {
  it("merges the judged scores with the deterministic three in rubric order", async () => {
    const run: JudgeRun = async () =>
      answer({ scores: { variety: 8, localExperience: 9, scheduleFeasibility: 10 } });

    const report = await evaluateItinerary(itinerary(2), request, run);

    expect(report.scores.map((score) => score.key)).toEqual([
      "geoClustering",
      "scheduleFeasibility",
      "budgetFit",
      "paceFit",
      "variety",
      "localExperience",
    ]);
    expect(report.scores.find((score) => score.key === "variety")?.score).toBe(8);
    expect(report.scores.find((score) => score.key === "localExperience")?.score).toBe(9);
    expect(report.overall).toBe(9.5);
    expect(report.passed).toBe(true);
    expect(report.itineraryRevision).toBe(2);
  });

  it("fails a plan below the pass threshold and keeps the judge's fixes", async () => {
    const run: JudgeRun = async () =>
      answer({
        scores: { variety: 4, localExperience: 5, scheduleFeasibility: 6 },
        issues: [
          {
            severity: "major",
            key: "variety",
            dayNumber: 1,
            description: "Two museums in one day.",
            fix: "Day 1: swap the second museum for a market visit in Alfama.",
          },
        ],
      });

    const report = await evaluateItinerary(itinerary(), request, run);

    expect(report.overall).toBe(7.5);
    expect(report.passed).toBe(false);
    expect(report.overall < PASS_THRESHOLD).toBe(true);
    expect(report.issues[0]?.fix).toContain("market visit");
  });

  it("sorts issues by severity so the planner sees critical problems first", async () => {
    const run: JudgeRun = async () =>
      answer({
        issues: [
          {
            severity: "minor",
            key: "localExperience",
            description: "One tourist-trap cafe.",
            fix: "Day 1: replace the cafe with a neighborhood bakery.",
          },
          {
            severity: "critical",
            key: "scheduleFeasibility",
            dayNumber: 1,
            description: "Museum is closed on Mondays.",
            fix: "Day 1: move the museum to Tuesday or pick an open one.",
          },
        ],
      });

    const report = await evaluateItinerary(itinerary(), request, run);

    expect(report.issues.map((issue) => issue.severity)).toEqual(["critical", "minor"]);
  });

  it("rejects a judge answer with a missing key or an empty fix", async () => {
    const missingKey: JudgeRun = async () => ({
      scores: {
        variety: { score: 10, rationale: "Varies." },
        localExperience: { score: 10, rationale: "Local." },
      },
      issues: [],
    });
    const emptyFix: JudgeRun = async () =>
      answer({
        issues: [
          {
            severity: "major",
            key: "variety",
            description: "Repeats museums.",
            fix: "",
          },
        ],
      });

    await expect(evaluateItinerary(itinerary(), request, missingKey)).rejects.toBeInstanceOf(JudgeError);
    await expect(evaluateItinerary(itinerary(), request, emptyFix)).rejects.toBeInstanceOf(JudgeError);
  });
});

describe("overallScore", () => {
  it("averages the scores and rounds to one decimal", () => {
    const scores = [10, 10, 10, 10, 10, 5].map((score, index) => ({
      key: ["geoClustering", "scheduleFeasibility", "budgetFit", "paceFit", "variety", "localExperience"][
        index
      ] as "variety",
      score,
      rationale: "test",
    }));
    expect(overallScore(scores)).toBe(9.2);
    expect(overallScore([])).toBe(0);
  });
});
