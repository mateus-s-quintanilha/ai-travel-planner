// TripCraft AI — evaluator-driven revision loop (Phase 2).
// Plans an itinerary, scores it with the evaluator, and while it fails and the revision
// cap is not reached, sends the evaluator's fixes back to the planner as repair issues.
// Every plan must still pass schema validation (planItinerary owns that repair loop).
// A judge failure or a failed revision never discards a valid plan: the loop returns
// the best plan it has, with the reports produced so far.

import {
  planItinerary,
  type PlanRun,
  type PlannedItinerary,
  type RepairNote,
} from "@/lib/agent/planner";
import { evaluateItinerary } from "@/lib/eval/evaluator";
import type { JudgeRun } from "@/lib/eval/judge";
import { isEngineError, type EngineUsage } from "@/lib/engines/types";
import type { EvaluationReport, TripRequest } from "@/lib/schemas/trip";

/** Revisions allowed after the first plan; 2 means 3 plans in total (the cap). */
export const MAX_REVISIONS = 2;

/** Fix instructions sent to the planner in one revision. The worst issues come first. */
export const MAX_REVISION_ISSUES = 12;

export interface RevisedPlan {
  /** Final plan. `itinerary.revision` is the revision that produced it (0 = first plan). */
  planned: PlannedItinerary;
  /** Report for the final plan, or undefined when no judge run was available or it failed. */
  report: EvaluationReport | undefined;
  /** Every report produced, oldest first. Empty when the plan was never evaluated. */
  reports: EvaluationReport[];
}

/** Turns a report's issues into planner repair lines, critical first. */
export function repairIssuesFrom(report: EvaluationReport): string[] {
  return report.issues.slice(0, MAX_REVISION_ISSUES).map((issue) => {
    const where = issue.dayNumber !== undefined ? `Day ${issue.dayNumber}: ` : "";
    return `[${issue.severity}] ${issue.key} — ${where}${issue.description} Fix: ${issue.fix}`;
  });
}

/**
 * Plans, evaluates and revises until the plan passes, the cap is reached, the judge
 * fails, or a revision fails. The demo engine is never judged: a deterministic mock
 * has no taste to score.
 */
export async function planWithRevisions(
  request: TripRequest,
  run: PlanRun,
  judgeRun: JudgeRun | undefined,
): Promise<RevisedPlan> {
  const first = await planItinerary(request, run);
  let planned: PlannedItinerary = {
    ...first,
    itinerary: { ...first.itinerary, revision: 0 },
  };
  const reports: EvaluationReport[] = [];

  if (!judgeRun || planned.demoMode) {
    return { planned, report: undefined, reports };
  }

  let revision = 0;
  for (;;) {
    let report: EvaluationReport;
    try {
      report = await evaluateItinerary(planned.itinerary, request, judgeRun);
    } catch {
      // The plan is valid; a failed judge is not a reason to throw it away.
      return { planned, report: undefined, reports };
    }
    reports.push(report);

    if (report.passed || revision >= MAX_REVISIONS) {
      return { planned, report, reports };
    }

    const repair: RepairNote = { attempt: revision + 1, issues: repairIssuesFrom(report) };
    let next: PlannedItinerary;
    try {
      next = await planItinerary(request, run, repair);
    } catch (caught) {
      // A disconnect ends the request; any other failure keeps the plan we already have.
      if (isEngineError(caught) && caught.aborted) throw caught;
      return { planned, report, reports };
    }

    revision += 1;
    planned = {
      ...next,
      itinerary: { ...next.itinerary, revision },
      usage: addUsage(planned.usage, next.usage),
      attempts: planned.attempts + next.attempts,
    };

    // The revision fell back to the demo engine: stop here, never judge the mock.
    if (planned.demoMode) {
      return { planned, report: undefined, reports };
    }
  }
}

function addUsage(total: EngineUsage, next: EngineUsage): EngineUsage {
  return {
    inputTokens: total.inputTokens + next.inputTokens,
    outputTokens: total.outputTokens + next.outputTokens,
    totalTokens: total.totalTokens + next.totalTokens,
    costMilliCents: total.costMilliCents + next.costMilliCents,
  };
}
