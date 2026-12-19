// TripCraft AI — planner agent with a bounded repair loop (Phase 1, task T008).
// Runs one generation attempt, validates the output against the Itinerary schema,
// and re-prompts with the validation issues up to MAX_REPAIR_ATTEMPTS times (FR-006).
// Costs are recomputed deterministically after validation, so the model's totals are
// never trusted (research R7). Engine failures (rate limits, auth) are not repaired
// here: they propagate so the failover chain (T010) can switch engines.

import { z } from "zod";

import { computeBudgetVerdict, recomputeCostBreakdown } from "@/lib/budget/math";
import type { EngineId } from "@/lib/env";
import {
  drainEngine,
  EngineError,
  type EngineResult,
  type EngineUsage,
  type PlanEngine,
} from "@/lib/engines/types";
import { Itinerary, type TripRequest } from "@/lib/schemas/trip";

/** Corrective re-prompts after the first attempt (3 attempts total). */
export const MAX_REPAIR_ATTEMPTS = 2;

const MAX_REPORTED_ISSUES = 10;

export const PLANNER_SYSTEM_PROMPT = `You are TripCraft's trip planner. You produce a day-by-day travel itinerary that matches the traveller's request exactly.

Rules you must follow:
- Group each day's activities into ONE neighborhood (the day's cluster). Never zigzag across the city within a day.
- At most 6 activities per day. Respect the requested pace.
- Every activity and meal has geo coordinates, a neighborhood, and a time slot.
- All money is integer minor units (cents). Never use decimals for money.
- Respect the party: children's ages, dietary needs and interests change what you suggest.
- Budget: the budget is a target to plan toward, not a ceiling to ignore. Work out the whole-party budget (multiply by the number of travellers when budget.perPerson is true). For a strict budget, plan the total to land close to it, roughly 85–100%, and never above it. For a flexible budget you may go up to about 110%. When the budget is tight, pick cheaper flights, lodging, activities and meals. Say honestly in the summary when it cannot be met.
- Dates: if dateRange is given, plan inside it. If dateRange is absent, the traveller left the dates open, so you choose them: pick a start date after today and a window that fits the budget with the cheapest sensible flights. Set date on every day in consecutive order from the start date, and set departDate and returnDate on each flight to match.
- Flights: include at least one flight option from the origin to the destination airport, with its price per person. Never claim a price, opening time or booking you cannot support; mark uncertain facts as estimates.
- If the destination is unfamiliar or ambiguous, say so in the summary instead of inventing places.
- Return only the itinerary object that matches the schema.`;

/** Feedback handed to the next attempt, built from the previous failed validation. */
export interface RepairNote {
  /** The failed attempt this note reports on (1-based). */
  attempt: number;
  issues: string[];
}

/**
 * One generation attempt. The planner owns the loop; the runner decides how to call
 * the model. Adapters that accept prompts (T009) will use `repair` to build the
 * corrective prompt.
 */
export type PlanRun = (
  request: TripRequest,
  repair: RepairNote | undefined,
) => Promise<EngineResult>;

export interface PlannedItinerary {
  itinerary: Itinerary;
  engineUsed: EngineId;
  model: string;
  /** Usage summed over every attempt, including rejected ones (they cost money too). */
  usage: EngineUsage;
  demoMode: boolean;
  attempts: number;
}

/** Wraps a PlanEngine as a PlanRun, passing repair issues through to the adapter. */
export function engineRunner(engine: PlanEngine, signal?: AbortSignal): PlanRun {
  return (request, repair) =>
    drainEngine(
      engine.generate(request, { signal, repairIssues: repair?.issues }),
    );
}

export async function planItinerary(
  request: TripRequest,
  run: PlanRun,
  initialRepair?: RepairNote,
): Promise<PlannedItinerary> {
  const usage: EngineUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, costMilliCents: 0 };
  const maxAttempts = MAX_REPAIR_ATTEMPTS + 1;
  let repair: RepairNote | undefined = initialRepair;
  let lastIssues: string[] = [];

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const result = await run(request, repair);
    addUsage(usage, result.usage);

    const parsed = Itinerary.safeParse(result.itinerary);
    if (parsed.success) {
      const costBreakdown = recomputeCostBreakdown(parsed.data, request);
      const budgetVerdict = computeBudgetVerdict(costBreakdown, request);

      // A strict budget is a hard limit: re-prompt with the overrun while attempts remain.
      // On the last attempt the over-budget plan is returned, and its verdict says so.
      const overStrictBudget = request.budget.strictness === "strict" && !budgetVerdict.fits;
      if (overStrictBudget && attempt < maxAttempts) {
        lastIssues = [
          `budget: ${budgetVerdict.explanation} Lower the total to fit within the budget (cheaper lodging, flights, activities and meals) and keep the same request.`,
        ];
        repair = { attempt, issues: lastIssues };
        continue;
      }

      return {
        itinerary: { ...parsed.data, costBreakdown, budgetVerdict },
        engineUsed: result.engineUsed,
        model: result.model,
        usage,
        demoMode: result.demoMode,
        attempts: attempt,
      };
    }

    lastIssues = formatIssues(parsed.error);
    repair = { attempt, issues: lastIssues };
  }

  throw new EngineError(
    "invalid_request",
    `Itinerary failed validation after ${maxAttempts} attempts: ${lastIssues.join("; ")}`,
    { retryable: false },
  );
}

function addUsage(total: EngineUsage, next: EngineUsage): void {
  total.inputTokens += next.inputTokens;
  total.outputTokens += next.outputTokens;
  total.totalTokens += next.totalTokens;
  total.costMilliCents += next.costMilliCents;
}

function formatIssues(error: z.ZodError): string[] {
  return error.issues
    .slice(0, MAX_REPORTED_ISSUES)
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
}
