// TripCraft AI — copy and selection rules for the planning page (task T016).
//
// The page itself is a client component driven by an async stream, so the
// decisions worth testing — what the progress panel says, how a failure is
// explained, which day is showing, where the share link points — live here as
// plain functions.

import type { GenerationFailure, GenerationStatus } from "@/hooks/useGeneration";
import type { DayPlan, TripRequest } from "@/lib/schemas/trip";

export interface StatusCopy {
  title: string;
  detail: string;
}

/**
 * Progress panel copy while the plan streams. `daysArrived` grows as `partial`
 * frames land, so the reader sees the plan building rather than a spinner
 * that says nothing (contracts/api.md § 2).
 */
export function planningStatus(input: {
  status: GenerationStatus;
  request: TripRequest | null;
  daysArrived: number;
}): StatusCopy | null {
  if (input.status !== "streaming") return null;

  const city = input.request?.destination?.city;
  const planned = input.request?.durationDays.max ?? 0;
  const title = city ? `Crafting ${city}…` : "Crafting your trip…";

  if (input.daysArrived === 0) {
    return {
      title,
      detail: "Matching neighbourhoods to days. The first day appears as soon as it is written.",
    };
  }

  const dayLabel = input.daysArrived === 1 ? "day" : "days";
  return {
    title,
    detail:
      planned > 0
        ? `${input.daysArrived} of ${planned} days ready — the plan keeps filling in.`
        : `${input.daysArrived} ${dayLabel} ready — the plan keeps filling in.`,
  };
}

export interface FailureCopy extends StatusCopy {
  /** Whether resubmitting the same request can plausibly succeed. */
  retryable: boolean;
}

/**
 * One explanation per failure code. Each says what happened and what the
 * reader can do; a failed run never leaves the form itself in doubt (FR-018).
 */
export function describeFailure(failure: GenerationFailure): FailureCopy {
  switch (failure.code) {
    case "validation_failed":
      return {
        title: "Those trip details were rejected",
        detail:
          "One of the fields is outside what the planner accepts. Your answers are still in the form — adjust the flagged fields and submit again.",
        retryable: false,
      };
    case "all_engines_failed":
      return {
        title: "No engine could write this plan",
        detail:
          "Every AI engine failed, including the fallback. Your trip details are safe — trying again usually works once the providers recover.",
        retryable: true,
      };
    case "midstream_interrupted":
      return {
        title: "The plan stopped part-way through",
        detail:
          "The stream ended before the last day arrived. The days already written stay on screen; try again to finish the plan.",
        retryable: true,
      };
    case "network_error":
      return {
        title: "Could not reach the planner",
        detail:
          "The request never made it out. Check your connection — your trip details are untouched.",
        retryable: true,
      };
    case "http_error":
      return {
        title: "The planner returned an error",
        detail: `${failure.message} Your trip details are untouched.`,
        retryable: true,
      };
    case "invalid_response":
    default:
      return {
        title: "Unexpected response from the planner",
        detail: `${failure.message} Your trip details are untouched.`,
        retryable: true,
      };
  }
}

/**
 * The day to show: the requested one when the plan has it, otherwise the first
 * day that arrived. `null` while no day has streamed in yet.
 */
export function pickActiveDay(
  days: Pick<DayPlan, "dayNumber">[],
  requested: number | null | undefined,
): number | null {
  if (days.length === 0) return null;
  if (typeof requested === "number" && days.some((day) => day.dayNumber === requested)) {
    return requested;
  }
  return days[0].dayNumber;
}

/** Path of the stored-trip page the done state links to (FR-016 / US4). */
export function sharePath(tripId: string): string {
  return `/trip/${encodeURIComponent(tripId)}`;
}

/** A chain of engines as the progress panel shows it: "Gemini → Groq". */
export function chainLabel(chain: string[], label: (engine: string) => string): string {
  return chain.map(label).join(" → ");
}
