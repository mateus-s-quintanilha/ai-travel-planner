import { describe, expect, it } from "vitest";

import type { RepairNote } from "@/lib/agent/planner";
import { EngineError, type EngineResult } from "@/lib/engines/types";
import { JudgeError, type JudgeRun } from "@/lib/eval/judge";
import {
  MAX_REVISIONS,
  MAX_REVISION_ISSUES,
  planWithRevisions,
  repairIssuesFrom,
} from "@/lib/eval/revision";
import type { DayPlan, EvaluationReport, Itinerary, TripRequest } from "@/lib/schemas/trip";

// Budget equals the recomputed plan total (2000 minor: one € lunch for two), and the
// day has 3 stops in one neighborhood: all three deterministic scores are 10.
const request: TripRequest = {
  mode: "known",
  origin: { label: "London, UK" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 1, max: 1 },
  budget: { totalMinor: 2000, perPerson: false, strictness: "strict" },
  party: { type: "couple", adults: 2, children: [] },
  pace: "balanced",
  interests: [],
  dietary: [],
};

function stop(name: string, timeSlot: DayPlan["activities"][number]["timeSlot"]) {
  return {
    name,
    type: "sightseeing" as const,
    geo: { lat: 38.7115, lng: -9.1299 },
    neighborhood: "Alfama",
    timeSlot,
    durationMin: 60,
    estCostMinor: 0,
    bookingRequired: false,
    kidFriendly: true,
    description: "A stop",
  };
}

function validPlan(): Itinerary {
  return {
    revision: 0,
    destination: { city: "Lisbon", country: "Portugal", geo: { lat: 38.7223, lng: -9.1393 } },
    title: "Lisbon",
    summary: "One day",
    flights: [],
    lodging: [],
    days: [
      {
        dayNumber: 1,
        cluster: "Alfama",
        activities: [
          stop("A", "morning"),
          stop("B", "afternoon"),
          stop("C", "evening"),
        ],
        meals: [
          {
            type: "lunch",
            suggestion: "Tasca in Alfama",
            priceBand: "€",
            geo: { lat: 38.7115, lng: -9.1299 },
          },
        ],
        walkingKmEstimate: 1,
      },
    ],
    costBreakdown: {
      flightsMinor: 0,
      lodgingMinor: 0,
      foodMinor: 2000,
      activitiesMinor: 0,
      localTransportMinor: 0,
      totalMinor: 2000,
      currency: "EUR",
    },
    budgetVerdict: { fits: true, explanation: "Fits" },
    practicalNotes: [],
  };
}

function resultWith(itinerary: Itinerary, demoMode = false): EngineResult {
  return {
    itinerary,
    engineUsed: demoMode ? "mock" : "gemini",
    model: demoMode ? "deterministic-mock" : "gemini-test",
    usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30, costMilliCents: 12 },
    demoMode,
  };
}

type JudgeScores = Partial<Record<"variety" | "localExperience" | "scheduleFeasibility", number>>;

const FIX = "Day 1: replace the second museum with a market visit in Alfama.";

function judgeAnswer(scores: JudgeScores = {}, issues: unknown[] = []) {
  const value = (key: keyof JudgeScores) => scores[key] ?? 10;
  return {
    scores: {
      variety: { score: value("variety"), rationale: "Variety check." },
      localExperience: { score: value("localExperience"), rationale: "Local check." },
      scheduleFeasibility: { score: value("scheduleFeasibility"), rationale: "Schedule check." },
    },
    issues,
  };
}

const lowAnswer = judgeAnswer(
  { variety: 2, localExperience: 5, scheduleFeasibility: 5 },
  [
    {
      severity: "major",
      key: "variety",
      dayNumber: 1,
      description: "Two museums in one day.",
      fix: FIX,
    },
  ],
);

const highAnswer = judgeAnswer();

describe("planWithRevisions", () => {
  it("returns a passing first plan after one evaluation and one planner call", async () => {
    let plannerCalls = 0;
    let judgeCalls = 0;
    const judgeRun: JudgeRun = async () => {
      judgeCalls += 1;
      return highAnswer;
    };

    const { planned, report, reports } = await planWithRevisions(
      request,
      async () => {
        plannerCalls += 1;
        return resultWith(validPlan());
      },
      judgeRun,
    );

    expect(plannerCalls).toBe(1);
    expect(judgeCalls).toBe(1);
    expect(planned.itinerary.revision).toBe(0);
    expect(report?.passed).toBe(true);
    expect(report?.overall).toBe(10);
    expect(reports).toHaveLength(1);
  });

  it("sends the evaluator's fixes back to the planner and bumps revision until it passes", async () => {
    const repairs: (RepairNote | undefined)[] = [];
    let judgeCalls = 0;
    const judgeRun: JudgeRun = async () => {
      judgeCalls += 1;
      return judgeCalls === 1 ? lowAnswer : highAnswer;
    };

    const { planned, report, reports } = await planWithRevisions(
      request,
      async (_req, repair) => {
        repairs.push(repair);
        return resultWith(validPlan());
      },
      judgeRun,
    );

    expect(repairs).toHaveLength(2);
    expect(repairs[0]).toBeUndefined();
    expect(repairs[1]?.issues.join("\n")).toContain(FIX);
    expect(judgeCalls).toBe(2);
    expect(reports).toHaveLength(2);
    expect(reports[0]?.passed).toBe(false);
    expect(reports[1]?.passed).toBe(true);
    expect(planned.itinerary.revision).toBe(1);
    expect(report?.itineraryRevision).toBe(1);
    // Usage covers both plans, including the rejected one.
    expect(planned.usage.costMilliCents).toBe(24);
    expect(planned.attempts).toBe(2);
  });

  it("stops at the revision cap when the plan never passes", async () => {
    const repairs: (RepairNote | undefined)[] = [];
    let plannerCalls = 0;
    let judgeCalls = 0;

    const { planned, report, reports } = await planWithRevisions(
      request,
      async (_req, repair) => {
        plannerCalls += 1;
        repairs.push(repair);
        return resultWith(validPlan());
      },
      async () => {
        judgeCalls += 1;
        return lowAnswer;
      },
    );

    expect(plannerCalls).toBe(MAX_REVISIONS + 1);
    expect(judgeCalls).toBe(MAX_REVISIONS + 1);
    expect(planned.itinerary.revision).toBe(MAX_REVISIONS);
    expect(reports).toHaveLength(MAX_REVISIONS + 1);
    expect(report?.passed).toBe(false);
    expect(report?.itineraryRevision).toBe(MAX_REVISIONS);
    expect(repairs.slice(1).map((note) => note?.attempt)).toEqual([1, 2]);
  });

  it("keeps the valid plan when the judge fails", async () => {
    let plannerCalls = 0;
    const failingJudge: JudgeRun = async () => {
      throw new JudgeError("Judge output failed validation");
    };

    const { planned, report, reports } = await planWithRevisions(
      request,
      async () => {
        plannerCalls += 1;
        return resultWith(validPlan());
      },
      failingJudge,
    );

    expect(plannerCalls).toBe(1);
    expect(planned.itinerary.revision).toBe(0);
    expect(planned.itinerary.days).toHaveLength(1);
    expect(report).toBeUndefined();
    expect(reports).toEqual([]);
  });

  it("stops revising when the judge fails on a later revision and keeps earlier reports", async () => {
    let judgeCalls = 0;
    const { planned, report, reports } = await planWithRevisions(
      request,
      async () => resultWith(validPlan()),
      async () => {
        judgeCalls += 1;
        if (judgeCalls === 1) return lowAnswer;
        throw new Error("judge network error");
      },
    );

    expect(planned.itinerary.revision).toBe(1);
    expect(report).toBeUndefined();
    expect(reports).toHaveLength(1);
    expect(reports[0]?.passed).toBe(false);
  });

  it("skips evaluation when no judge run is available", async () => {
    const { planned, report, reports } = await planWithRevisions(
      request,
      async () => resultWith(validPlan()),
      undefined,
    );

    expect(planned.itinerary.revision).toBe(0);
    expect(report).toBeUndefined();
    expect(reports).toEqual([]);
  });

  it("never judges a demo-mode plan", async () => {
    let judgeCalls = 0;
    const { report, reports } = await planWithRevisions(
      request,
      async () => resultWith(validPlan(), true),
      async () => {
        judgeCalls += 1;
        return highAnswer;
      },
    );

    expect(judgeCalls).toBe(0);
    expect(report).toBeUndefined();
    expect(reports).toEqual([]);
  });

  it("keeps the previous plan when a revision fails to produce a valid plan", async () => {
    let plannerCalls = 0;
    const { planned, report, reports } = await planWithRevisions(
      request,
      async () => {
        plannerCalls += 1;
        if (plannerCalls > 1) throw new EngineError("rate_limited", "Rate limited (429)");
        return resultWith(validPlan());
      },
      async () => lowAnswer,
    );

    expect(plannerCalls).toBe(2);
    expect(planned.itinerary.revision).toBe(0);
    expect(report?.passed).toBe(false);
    expect(reports).toHaveLength(1);
  });

  it("propagates an aborted revision instead of keeping the old plan", async () => {
    let plannerCalls = 0;
    const run = async () => {
      plannerCalls += 1;
      if (plannerCalls > 1) {
        throw new EngineError("unknown", "Generation aborted", { aborted: true });
      }
      return resultWith(validPlan());
    };

    await expect(planWithRevisions(request, run, async () => lowAnswer)).rejects.toMatchObject({
      aborted: true,
    });
  });
});

describe("repairIssuesFrom", () => {
  it("formats each issue with severity, key, day and fix", () => {
    const report = {
      itineraryRevision: 0,
      scores: [],
      overall: 6,
      passed: false,
      issues: [
        {
          severity: "critical",
          key: "budgetFit",
          description: "Total is 20% above the budget.",
          fix: "Lower lodging cost.",
        },
        {
          severity: "major",
          key: "variety",
          dayNumber: 2,
          description: "Two museums in one day.",
          fix: FIX,
        },
      ],
    } satisfies EvaluationReport;

    const lines = repairIssuesFrom(report);

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("[critical] budgetFit — Total is 20% above the budget. Fix: Lower lodging cost.");
    expect(lines[1]).toBe(`[major] variety — Day 2: Two museums in one day. Fix: ${FIX}`);
  });

  it("caps the lines at MAX_REVISION_ISSUES", () => {
    const issue = {
      severity: "minor" as const,
      key: "paceFit" as const,
      description: "Day has too many activities.",
      fix: "Remove one activity.",
    };
    const report = {
      itineraryRevision: 0,
      scores: [],
      overall: 5,
      passed: false,
      issues: Array.from({ length: MAX_REVISION_ISSUES + 4 }, () => issue),
    } satisfies EvaluationReport;

    expect(repairIssuesFrom(report)).toHaveLength(MAX_REVISION_ISSUES);
  });
});
