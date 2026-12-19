// TripCraft AI — LLM judge for the three taste rubric keys (Phase 2).
// geoClustering, paceFit and budgetFit are measured in code (rubric.ts).
// variety, localExperience and scheduleFeasibility need judgment, so a model scores
// them on the same 0–10 scale. The run is injectable, so tests never call a model.

import { z } from "zod";

import type { RubricIssue, RubricScore } from "@/lib/eval/rubric";
import type { Itinerary, TripRequest } from "@/lib/schemas/trip";

export const JUDGE_KEYS = ["variety", "localExperience", "scheduleFeasibility"] as const;

const JudgeScore = z.object({
  score: z.number().min(0).max(10),
  rationale: z.string().min(1),
});

/** What the judge model must return. Only the three keys it owns; code scores the rest. */
export const JudgeOutput = z.object({
  scores: z.object({
    variety: JudgeScore,
    localExperience: JudgeScore,
    scheduleFeasibility: JudgeScore,
  }),
  issues: z
    .array(
      z.object({
        severity: z.enum(["critical", "major", "minor"]),
        key: z.enum(JUDGE_KEYS),
        dayNumber: z.number().int().min(1).optional(),
        description: z.string().min(1),
        fix: z.string().min(1),
      }),
    )
    .default([]),
});

export type JudgeOutputValue = z.infer<typeof JudgeOutput>;

export interface JudgeInput {
  request: TripRequest;
  itinerary: Itinerary;
}

/** Raw model output for one evaluation. Injected, so tests answer without a model. */
export type JudgeRun = (input: JudgeInput) => Promise<unknown>;

export interface JudgeVerdict {
  scores: RubricScore[];
  issues: RubricIssue[];
}

/** The model answered, but not in the shape the report needs. */
export class JudgeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JudgeError";
  }
}

export const JUDGE_SYSTEM_PROMPT = `You are TripCraft's plan judge. You score a finished day-by-day travel itinerary against three quality criteria, each from 0 to 10.

Criteria:
- variety: the plan does not repeat the same kind of activity (not several museums in a row), it uses the traveller's interests, and it meets the children's needs when children travel.
- localExperience: meals and activities feel local — real local dishes, places locals use, not tourist traps — and the traveller's dietary needs are respected.
- scheduleFeasibility: each day's time slots fit the stated opening hours, the travel time between stops is realistic, and the day is not over-filled for the time it has.

Rules:
- Score each criterion from 0 to 10, in whole or half points. 10 means no problem. 8 is the pass mark.
- A score below 8 must come with at least one issue for that criterion.
- Each issue that applies to one day sets dayNumber. Every issue has a "fix": one direct instruction the planner can apply, for example "Day 2: replace the second museum with a market visit in the same neighborhood."
- Do not score cost, distance or pace. Those checks run in code.
- Return only the JSON object.`;

/** The prompt body sent with JUDGE_SYSTEM_PROMPT: the request plus the full plan. */
export function buildJudgePrompt(request: TripRequest, itinerary: Itinerary): string {
  return [
    "Trip request (JSON):",
    JSON.stringify(request),
    "",
    "Itinerary to judge (JSON):",
    JSON.stringify(itinerary),
  ].join("\n");
}

/** Runs the judge and validates its answer into the shared rubric shape. */
export async function judgeItinerary(input: JudgeInput, run: JudgeRun): Promise<JudgeVerdict> {
  const raw = await run(input);
  const parsed = JudgeOutput.safeParse(raw);
  if (!parsed.success) {
    throw new JudgeError(
      `Judge output failed validation: ${parsed.error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
        .join("; ")}`,
    );
  }

  const { scores, issues } = parsed.data;
  return {
    scores: JUDGE_KEYS.map((key) => ({
      key,
      score: scores[key].score,
      rationale: scores[key].rationale,
    })),
    issues,
  };
}
