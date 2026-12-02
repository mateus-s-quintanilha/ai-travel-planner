// TripCraft AI — POST /api/generate wire contract (Phase 1, tasks T011/T014).
// The event union lives here rather than in the route file so the client stream
// reader (useGeneration) shares the exact shape the server emits, and a change to
// one side fails type-check on the other.

import type { EngineId } from "@/lib/env";
import type { PartialItinerary } from "@/lib/engines/types";

export type GenerateErrorCode = "all_engines_failed" | "validation_failed" | "midstream_interrupted";

export const GENERATE_ERROR_CODES: readonly GenerateErrorCode[] = [
  "all_engines_failed",
  "validation_failed",
  "midstream_interrupted",
];

/** Newline-delimited JSON frames, in the order the stream can legitimately emit them. */
export type GenerateEvent =
  | { type: "meta"; engineChain: EngineId[] }
  | { type: "partial"; data: PartialItinerary }
  | {
      type: "done";
      tripId: string;
      engine: EngineId;
      costMilliCents: number;
      demoMode: boolean;
    }
  | { type: "error"; code: GenerateErrorCode; message: string };
