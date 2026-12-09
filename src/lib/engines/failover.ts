// TripCraft AI — failover executor (Phase 1, task T010).
// Walks the engine chain in order (locked decision #13, FR-011):
// - Advance to the next engine only on rate_limited or auth failures, and only
//   before the first chunk has been forwarded to the client.
// - A parse failure (the model wrote nothing usable) re-runs the same engine once,
//   before or after the first chunk. The retry numbers its days from 0 again, so the
//   client redraws the plan from the retry instead of keeping a broken half-plan.
// - After the first chunk, never switch engines; the error surfaces to the user.
// - Retry-After is honored only when it would actually wait, with ±20% jitter.
// - When the chain is exhausted, the mock (always last in the chain) serves the
//   request and its result carries demoMode: true.

import type { EngineId } from "@/lib/env";
import {
  drainEngine,
  EngineError,
  fromAiSdkError,
  type EngineResult,
  type ItineraryChunk,
  type PlanEngine,
} from "@/lib/engines/types";
import type { TripRequest } from "@/lib/schemas/trip";

/** Waits longer than this are not worth holding the request for; fail over instead. */
export const MAX_RETRY_WAIT_MS = 2_000;

/** Total attempts per engine when its output fails to parse: the first run + one retry. */
export const MAX_PARSE_ATTEMPTS = 2;

/** Added to the repair notes of a retry after the model's reply could not be parsed. */
export const PARSE_RETRY_HINT =
  "Your previous reply could not be parsed as the itinerary JSON. Return one complete, valid itinerary object.";

/** Waiter injected so tests run instantly; production uses setTimeout. */
export type Sleep = (ms: number) => Promise<void>;

export interface FailoverOptions {
  signal?: AbortSignal;
  /** Validation issues from a previous attempt, forwarded to the engine (T008 repair loop). */
  repairIssues?: string[];
  sleep?: Sleep;
  /** Jitter source in [0, 1); defaults to Math.random. */
  random?: () => number;
  /** Called for each forwarded chunk, so the caller can stream it to the client. */
  onChunk?: (chunk: ItineraryChunk) => void;
  /** Called when the chain moves to the next engine (for trace metadata). */
  onFailover?: (from: EngineId, error: EngineError) => void;
}

const defaultSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Applies ±20% jitter to a provider wait hint. */
export function jitterWait(ms: number, random: () => number): number {
  const factor = 0.8 + random() * 0.4;
  return Math.round(ms * factor);
}

/**
 * Runs the chain until an engine succeeds. Throws only if the chain has no engine
 * that can serve the request, or if an error surfaces after the first chunk. A parse
 * failure retries the same engine once before the error is reported.
 */
export async function generateWithFailover(
  engines: PlanEngine[],
  request: TripRequest,
  options: FailoverOptions = {},
): Promise<EngineResult> {
  if (engines.length === 0) {
    throw new EngineError("unknown", "No engines are configured", { retryable: false });
  }

  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;

  let lastError: EngineError | undefined;

  for (const engine of engines) {
    for (let attempt = 1; ; attempt++) {
      let forwarded = false;
      try {
        return await drainEngine(
          engine.generate(request, {
            signal: options.signal,
            repairIssues: repairIssuesForAttempt(options.repairIssues, attempt),
          }),
          (chunk) => {
            forwarded = true;
            options.onChunk?.(chunk);
          },
        );
      } catch (caught) {
        const error = caught instanceof EngineError ? caught : fromAiSdkError(caught, engine.id);

        // A cancellation has no client left and never retries or switches engines.
        if (error.aborted) throw error;

        // Unusable output is a transient model problem, not a dead engine: re-run the same
        // engine once. This is safe after days were forwarded, because the retry starts its
        // day list again at index 0 and the client redraws the plan from it.
        if (error.parseFailure && attempt < MAX_PARSE_ATTEMPTS) continue;

        // Once a chunk reached the client, the request cannot move to another engine.
        if (forwarded) throw error;

        if (!shouldFailOver(error)) throw error;

        lastError = error;
        options.onFailover?.(engine.id, error);

        // Honor a short Retry-After before moving on; otherwise switch immediately.
        if (
          error.retryAfterMs !== undefined &&
          error.retryAfterMs > 0 &&
          error.retryAfterMs <= MAX_RETRY_WAIT_MS
        ) {
          await sleep(jitterWait(error.retryAfterMs, random));
        }
        break;
      }
    }
  }

  throw lastError ?? new EngineError("unknown", "All engines failed", { retryable: false });
}

/** The first attempt keeps the caller's notes; a parse retry adds the parse hint. */
function repairIssuesForAttempt(
  issues: string[] | undefined,
  attempt: number,
): string[] | undefined {
  if (attempt === 1) return issues;
  return [...(issues ?? []), PARSE_RETRY_HINT];
}

/**
 * Rate limits and auth failures move the request to the next engine. So does a provider
 * rejection (e.g. 400 "API key not valid" or 404 "model not found"), which is a config
 * problem on that engine, not a problem with the trip. Parse failures are excluded: they
 * are handled by the same-engine retry above and must surface if that also fails.
 */
export function shouldFailOver(error: EngineError): boolean {
  if (error.kind === "rate_limited" || error.kind === "auth") return true;
  return error.kind === "invalid_request" && !error.parseFailure;
}
