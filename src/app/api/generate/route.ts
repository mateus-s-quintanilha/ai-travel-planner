// TripCraft AI — POST /api/generate (Phase 1, task T011).
// Streaming generation endpoint per contracts/api.md: validates the TripRequest
// (400 + issues), then emits newline-delimited JSON `meta`/`partial`/`done`/`error`
// events. Generation runs the planner's repair loop (T008) over the failover chain
// (T010): a 429 switches engines silently before the first chunk, and a parse failure
// re-runs the same engine once. Each `partial` frame carries every day received so far,
// so the client shows a growing plan rather than only the newest day. The validated
// itinerary is persisted with its provenance (engine, cost, status) on the way to
// `done`. Every engine attempt is traced via `tracedEngine` (FR-013). After the
// validated plan, the Phase 2 evaluator scores it and a revision loop feeds its
// fixes back to the planner (planWithRevisions); a judge failure keeps the plan.

import type { PlanRun } from "@/lib/agent/planner";
import { db } from "@/lib/db";
import type { EngineId } from "@/lib/env";
import { createModelJudgeRun } from "@/lib/eval/judge-model";
import { planWithRevisions } from "@/lib/eval/revision";
import type { JudgeRun } from "@/lib/eval/judge";
import { generateWithFailover } from "@/lib/engines/failover";
import { buildEngineRegistry } from "@/lib/engines/registry";
import { isEngineError, type PlanEngine } from "@/lib/engines/types";
import type { GenerateErrorCode, GenerateEvent } from "@/lib/generate-contract";
import { flushTraces, startTrace } from "@/lib/observability/langfuse";
import { tracedEngine, type GenerationParent } from "@/lib/observability/trace";
import { TripRequest, type DayPlan } from "@/lib/schemas/trip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The wire contract is shared with the client stream reader (T014).
export type { GenerateErrorCode, GenerateEvent };

/** Persistence seam: the Trip row's status transitions (planning → completed | failed). */
export interface TripStore {
  start(input: { requestJson: string }): Promise<string>;
  complete(
    id: string,
    input: { itineraryJson: string; engineUsed: EngineId; generationCostMilliCents: number },
  ): Promise<void>;
  fail(id: string): Promise<void>;
}

export interface GenerateDeps {
  /** Env for the engine registry; defaults to process.env. */
  env?: Record<string, string | undefined>;
  /** Pre-built chain (tests); otherwise resolved from env + registry. */
  engines?: PlanEngine[];
  store?: TripStore;
  /** Langfuse trace for per-attempt spans. Undefined starts one; null disables tracing. */
  parent?: GenerationParent | null;
  flush?: () => Promise<void>;
  /** LLM judge for the revision loop. Undefined uses the first keyed engine; null disables it. */
  judgeRun?: JudgeRun | null;
}

const prismaStore: TripStore = {
  async start({ requestJson }) {
    const trip = await db.trip.create({ data: { requestJson, status: "planning" } });
    return trip.id;
  },
  async complete(id, input) {
    await db.trip.update({
      where: { id },
      data: {
        itineraryJson: input.itineraryJson,
        engineUsed: input.engineUsed,
        generationCostMilliCents: input.generationCostMilliCents,
        status: "completed",
      },
    });
  },
  async fail(id) {
    await db.trip.update({ where: { id }, data: { status: "failed" } });
  },
};

export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => undefined);
  return handleGenerate(body, request.signal);
}

/** Body-in / streaming-Response-out, with injectable dependencies for contract tests. */
export async function handleGenerate(
  body: unknown,
  signal?: AbortSignal,
  deps: GenerateDeps = {},
): Promise<Response> {
  const parsed = TripRequest.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_request", issues: parsed.error.issues },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  const request = parsed.data;
  const chain = deps.engines ?? buildEngineRegistry(deps.env ?? process.env).engines;
  const chainIds = chain.map((engine) => engine.id);

  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: GenerateEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      send({ type: "meta", engineChain: chainIds });

      const parent =
        deps.parent !== undefined
          ? deps.parent
          : startTrace({
              traceName: "generate",
              metadata: {
                destination: request.destination?.city ?? "unknown",
                engineChain: chainIds.join(","),
              },
            });
      const store = deps.store ?? prismaStore;
      const traceEngines = chain.map((engine) => tracedEngine(engine, parent));
      const judgeRun =
        deps.judgeRun !== undefined
          ? (deps.judgeRun ?? undefined)
          : createModelJudgeRun(deps.env ?? process.env, signal);

      let tripId: string | null = null;
      let forwarded = false;
      // Days already sent to the client. A retried attempt starts again at index 0 and
      // replaces this list, so the client never mixes days from two attempts.
      let streamedDays: DayPlan[] = [];

      try {
        tripId = await store.start({ requestJson: JSON.stringify(request) });

        const run: PlanRun = (_request, repair) =>
          generateWithFailover(traceEngines, request, {
            signal,
            repairIssues: repair?.issues,
            onChunk: (chunk) => {
              forwarded = true;
              if (chunk.index === 0) streamedDays = [];
              streamedDays = [...streamedDays, ...(chunk.partial.days ?? [])];
              send({ type: "partial", data: { ...chunk.partial, days: streamedDays } });
            },
          });

        // planItinerary validates and repairs the plan; the revision loop then scores
        // it and sends the evaluator's fixes back to the planner until it passes or
        // the revision cap is reached (a judge failure keeps the valid plan).
        const { planned } = await planWithRevisions(request, run, judgeRun);

        await store.complete(tripId, {
          itineraryJson: JSON.stringify(planned.itinerary),
          engineUsed: planned.engineUsed,
          generationCostMilliCents: planned.usage.costMilliCents,
        });

        // The validated plan is the last `partial` the client renders: it adds the
        // recomputed costBreakdown + budgetVerdict the streamed chunks never carry,
        // so a client that only reads the stream still ends with the real totals.
        send({ type: "partial", data: planned.itinerary });

        send({
          type: "done",
          tripId,
          engine: planned.engineUsed,
          costMilliCents: planned.usage.costMilliCents,
          demoMode: planned.demoMode,
        });
      } catch (caught) {
        // A disconnect has no client left to receive the event.
        if (!(isEngineError(caught) && caught.aborted)) {
          if (tripId) await store.fail(tripId).catch(() => {});
          send({
            type: "error",
            code: errorCode(caught, forwarded),
            message: caught instanceof Error ? caught.message : "Generation failed",
          });
        }
      } finally {
        await (deps.flush ?? flushTraces)().catch(() => {});
        closed = true;
        controller.close();
      }
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
}

/**
 * Contract codes: once a partial reached the client the stream cannot recover, so the
 * failure is `midstream_interrupted`; a pre-stream contract failure is
 * `validation_failed`; anything else means no engine could serve the request.
 */
function errorCode(error: unknown, forwarded: boolean): GenerateErrorCode {
  if (forwarded) return "midstream_interrupted";
  if (isEngineError(error) && error.kind === "invalid_request") return "validation_failed";
  return "all_engines_failed";
}
