// TripCraft AI — per-attempt generation tracing (Phase 1, task T006).
// Wraps one engine attempt and records its engine, model, outcome, tokens and
// estimated cost. Tracing is best-effort: a missing parent trace (no Langfuse keys)
// or a failing tracer never changes the result or the error of the attempt.

import type { EngineId } from "@/lib/env";
import {
  isEngineError,
  type EngineResult,
  type GenerateOptions,
  type ItineraryChunk,
  type PlanEngine,
} from "@/lib/engines/types";
import type { TripRequest } from "@/lib/schemas/trip";

/** The subset of a Langfuse trace this helper needs (keeps it testable without the SDK). */
export interface GenerationParent {
  generation(body: {
    name: string;
    model: string;
    startTime: Date;
    metadata?: Record<string, string | number | boolean>;
  }): { end(body: GenerationEnd): unknown };
}

export interface GenerationEnd {
  endTime: Date;
  level?: "DEFAULT" | "ERROR";
  statusMessage?: string;
  output?: Record<string, string | number | boolean>;
  usage?: { input: number; output: number; total: number };
  metadata?: Record<string, string | number | boolean>;
}

export interface GenerationAttempt {
  engineId: EngineId;
  model: string;
  /** Trace to attach to. Null/undefined when Langfuse is not configured. */
  parent?: GenerationParent | null;
}

/**
 * Runs one generation attempt, recording a span for it on the parent trace.
 * Returns or rethrows exactly what `fn` does.
 */
export async function traceGeneration(
  attempt: GenerationAttempt,
  fn: () => Promise<EngineResult>,
): Promise<EngineResult> {
  const span = openGeneration(attempt);

  try {
    const result = await fn();
    closeGeneration(span, {
      endTime: new Date(),
      output: { engineUsed: result.engineUsed, demoMode: result.demoMode },
      usage: {
        input: result.usage.inputTokens,
        output: result.usage.outputTokens,
        total: result.usage.totalTokens,
      },
      metadata: { outcome: "success", costMilliCents: result.usage.costMilliCents },
    });
    return result;
  } catch (error) {
    closeGeneration(span, {
      endTime: new Date(),
      level: "ERROR",
      statusMessage: error instanceof Error ? error.message : "Unknown engine failure",
      metadata: {
        outcome: "error",
        errorKind: isEngineError(error) ? error.kind : "unknown",
        aborted: isEngineError(error) ? error.aborted : false,
      },
    });
    throw error;
  }
}

/**
 * Wraps an engine so the failover chain (T010) records one span per engine attempt:
 * which engine ran, which engine served, tokens, cost, and the failure kind. The
 * wrapper forwards chunks and results untouched; tracing stays best-effort.
 */
export function tracedEngine(
  engine: PlanEngine,
  parent: GenerationParent | null | undefined,
): PlanEngine {
  if (!parent) return engine;

  return {
    id: engine.id,
    model: engine.model,
    async *generate(
      request: TripRequest,
      options?: GenerateOptions,
    ): AsyncGenerator<ItineraryChunk, EngineResult, void> {
      const span = openGeneration({ engineId: engine.id, model: engine.model, parent });
      const startedAt = new Date();

      try {
        const source = engine.generate(request, options);
        let step = await source.next();
        while (!step.done) {
          yield step.value;
          step = await source.next();
        }

        const result = step.value;
        closeGeneration(span, {
          endTime: new Date(),
          output: { engineUsed: result.engineUsed, demoMode: result.demoMode },
          usage: {
            input: result.usage.inputTokens,
            output: result.usage.outputTokens,
            total: result.usage.totalTokens,
          },
          metadata: {
            outcome: "success",
            costMilliCents: result.usage.costMilliCents,
            durationMs: Date.now() - startedAt.getTime(),
          },
        });
        return result;
      } catch (error) {
        closeGeneration(span, {
          endTime: new Date(),
          level: "ERROR",
          statusMessage: error instanceof Error ? error.message : "Unknown engine failure",
          metadata: {
            outcome: "error",
            errorKind: isEngineError(error) ? error.kind : "unknown",
            aborted: isEngineError(error) ? error.aborted : false,
            durationMs: Date.now() - startedAt.getTime(),
          },
        });
        throw error;
      }
    },
  };
}

type OpenSpan = { end(body: GenerationEnd): unknown } | null;

function openGeneration(attempt: GenerationAttempt): OpenSpan {
  if (!attempt.parent) return null;
  try {
    return attempt.parent.generation({
      name: `generate:${attempt.engineId}`,
      model: attempt.model,
      startTime: new Date(),
      metadata: { engineId: attempt.engineId },
    });
  } catch {
    return null;
  }
}

function closeGeneration(span: OpenSpan, body: GenerationEnd): void {
  if (!span) return;
  try {
    span.end(body);
  } catch {
    // Tracing must never change the attempt's outcome.
  }
}
