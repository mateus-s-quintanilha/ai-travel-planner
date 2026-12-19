// TripCraft AI — evaluator (Phase 2): merges the deterministic rubric with the LLM judge.
// rubric.ts measures geoClustering, paceFit and budgetFit in code; judge.ts asks a model
// for variety, localExperience and scheduleFeasibility. The result is one
// EvaluationReport with all six keys, an overall score, a pass flag and merged issues.
// A judge failure throws JudgeError: there is no report without the three taste scores.

import { judgeItinerary, type JudgeRun } from "@/lib/eval/judge";
import {
  evaluateDeterministic,
  type RubricIssue,
  type RubricKeyValue,
  type RubricScore,
} from "@/lib/eval/rubric";
import type { EvaluationReport, Itinerary, TripRequest } from "@/lib/schemas/trip";

/** A plan passes at 8.0 or more on the overall score (project plan). */
export const PASS_THRESHOLD = 8;

/** Report order: the fixed order of the six rubric keys. */
const KEY_ORDER: RubricKeyValue[] = [
  "geoClustering",
  "scheduleFeasibility",
  "budgetFit",
  "paceFit",
  "variety",
  "localExperience",
];

const SEVERITY_ORDER = { critical: 0, major: 1, minor: 2 } as const;

/** Mean of the scores, rounded to one decimal. */
export function overallScore(scores: RubricScore[]): number {
  if (scores.length === 0) return 0;
  const total = scores.reduce((sum, entry) => sum + entry.score, 0);
  return Math.round((total / scores.length) * 10) / 10;
}

export async function evaluateItinerary(
  itinerary: Itinerary,
  request: TripRequest,
  run: JudgeRun,
): Promise<EvaluationReport> {
  const deterministic = evaluateDeterministic(itinerary, request);
  const judged = await judgeItinerary({ request, itinerary }, run);

  const scores = [...deterministic.scores, ...judged.scores].sort(
    (a, b) => KEY_ORDER.indexOf(a.key) - KEY_ORDER.indexOf(b.key),
  );
  // Critical issues first, so the planner fixes the worst problem before the small ones.
  const issues: RubricIssue[] = [...deterministic.issues, ...judged.issues].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
  );
  const overall = overallScore(scores);

  return {
    itineraryRevision: itinerary.revision,
    scores,
    overall,
    passed: overall >= PASS_THRESHOLD,
    issues,
  };
}
