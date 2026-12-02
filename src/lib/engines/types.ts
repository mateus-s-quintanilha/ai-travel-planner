// TripCraft AI — engine abstraction (Phase 1, task T003)
// The contract every generation engine (gemini | groq | mock) implements, plus the
// failure taxonomy the failover chain (T010) switches on.
//
// Streaming shape: `generate()` is an async generator. Anything thrown *before* the
// first yielded chunk is a pre-stream failure — the only point where failover may
// swap engines (locked decision #13, FR-011). Anything thrown after the first chunk
// is a mid-stream interruption and must surface to the user instead.

import {
  APICallError,
  JSONParseError,
  LoadAPIKeyError,
  NoObjectGeneratedError,
  RetryError,
  TypeValidationError,
} from "ai";

import type { EngineId } from "@/lib/env";
import type { DayPlan, Itinerary, TripRequest } from "@/lib/schemas/trip";

// ---------- Failure taxonomy ----------

export type EngineFailureKind = "rate_limited" | "auth" | "invalid_request" | "unknown";

const RETRYABLE_BY_KIND: Record<EngineFailureKind, boolean> = {
  rate_limited: true,
  auth: false,
  invalid_request: false,
  unknown: false,
};

export interface EngineErrorOptions {
  engineId?: EngineId;
  /** Overrides the per-kind default (e.g. a 500 is `unknown` but worth retrying). */
  retryable?: boolean;
  /** Provider wait hint in ms, from `Retry-After` — consumed by T010 with jitter. */
  retryAfterMs?: number;
  statusCode?: number;
  /** Client disconnected / generation cancelled: never fail over on this. */
  aborted?: boolean;
  /**
   * The model's output could not be parsed or validated against the contract.
   * Transient: failover re-runs the same engine once before the error surfaces.
   */
  parseFailure?: boolean;
  cause?: unknown;
}

export class EngineError extends Error {
  readonly kind: EngineFailureKind;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly statusCode?: number;
  readonly engineId?: EngineId;
  readonly aborted: boolean;
  readonly parseFailure: boolean;

  constructor(kind: EngineFailureKind, message: string, options: EngineErrorOptions = {}) {
    super(message);
    this.name = "EngineError";
    this.kind = kind;
    this.retryable = options.retryable ?? RETRYABLE_BY_KIND[kind];
    this.retryAfterMs = options.retryAfterMs;
    this.statusCode = options.statusCode;
    this.engineId = options.engineId;
    this.aborted = options.aborted ?? false;
    this.parseFailure = options.parseFailure ?? false;
    if (options.cause !== undefined) this.cause = options.cause;
  }

  /** Re-tag with the engine that produced the failure (registry/failover need this). */
  withEngine(engineId: EngineId): EngineError {
    return new EngineError(this.kind, this.message, {
      engineId,
      retryable: this.retryable,
      retryAfterMs: this.retryAfterMs,
      statusCode: this.statusCode,
      aborted: this.aborted,
      parseFailure: this.parseFailure,
      cause: this.cause,
    });
  }
}

// ---------- AI SDK 7 error mapping ----------

/**
 * Maps any thrown value onto the taxonomy. Never throws (a provider can reject with
 * a string, a DOMException, or a wrapper thrown by the AI SDK's retry layer).
 */
export function fromAiSdkError(error: unknown, engineId?: EngineId): EngineError {
  if (error instanceof EngineError) {
    return engineId ? error.withEngine(engineId) : error;
  }

  // The SDK's own retry layer wraps the underlying provider error.
  if (error instanceof RetryError) {
    if (error.reason === "abort") {
      return new EngineError("unknown", "Generation aborted before completion", {
        engineId,
        aborted: true,
        cause: error,
      });
    }
    const underlying = error.lastError ?? error.errors[error.errors.length - 1] ?? error;
    return fromAiSdkError(underlying, engineId);
  }

  if (error instanceof APICallError) {
    const statusCode = error.statusCode;
    const retryAfterMs = parseRetryAfter(headerValue(error.responseHeaders, "retry-after"));
    const host = safeHost(error.url);
    const base: EngineErrorOptions = { engineId, statusCode, retryAfterMs, cause: error };

    if (statusCode === 429) {
      return new EngineError(
        "rate_limited",
        `Rate limited (429)${host ? ` by ${host}` : ""}`,
        base,
      );
    }
    if (statusCode === 401 || statusCode === 403) {
      return new EngineError("auth", `Rejected credentials (${statusCode})`, base);
    }
    if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
      // 408/409/425 are 4xx but transient; everything else is the caller's problem.
      const transient = statusCode === 408 || statusCode === 409 || statusCode === 425;
      return new EngineError("invalid_request", `Provider rejected the request (${statusCode})`, {
        ...base,
        retryable: transient,
      });
    }
    return new EngineError(
      "unknown",
      `Upstream error${statusCode !== undefined ? ` (${statusCode})` : ""}${host ? ` from ${host}` : ""}`,
      { ...base, retryable: error.isRetryable || (statusCode !== undefined && statusCode >= 500) },
    );
  }

  if (error instanceof LoadAPIKeyError) {
    return new EngineError("auth", "Missing or invalid provider API key", { engineId, cause: error });
  }

  // Model output that failed the Zod contract — the repair loop (T008) re-prompts.
  if (
    error instanceof NoObjectGeneratedError ||
    error instanceof TypeValidationError ||
    error instanceof JSONParseError
  ) {
    return new EngineError(
      "invalid_request",
      `Model output failed the itinerary contract: ${error.message}`,
      { engineId, retryable: true, parseFailure: true, cause: error },
    );
  }

  if (isAbortError(error)) {
    return new EngineError("unknown", "Generation aborted", {
      engineId,
      aborted: true,
      cause: error,
    });
  }

  return new EngineError("unknown", errorMessage(error), { engineId, cause: error });
}

export function isEngineError(value: unknown): value is EngineError {
  return value instanceof EngineError;
}

/**
 * Parses an HTTP `Retry-After` value (delta-seconds or HTTP-date) into ms from `now`.
 * Returns undefined when absent or unparseable; clamps past dates to 0.
 */
export function parseRetryAfter(value: string | undefined, now: number = Date.now()): number | undefined {
  if (value === undefined) return undefined;
  const raw = value.trim();
  if (raw.length === 0) return undefined;

  if (/^\d+(\.\d+)?$/.test(raw)) {
    const seconds = Number(raw);
    return Number.isFinite(seconds) ? Math.max(0, Math.round(seconds * 1000)) : undefined;
  }

  const at = Date.parse(raw);
  if (Number.isNaN(at)) return undefined;
  return Math.max(0, at - now);
}

/** Case-insensitive header lookup (provider header casing is not guaranteed). */
export function headerValue(
  headers: Record<string, string> | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return value;
  }
  return undefined;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return "Unknown engine failure";
  }
}

function safeHost(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
}

// ---------- Engine contract ----------

export interface EngineUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  /** Estimated generation cost in milli-cents (1/1000 cent) — 0 for the mock. */
  costMilliCents: number;
}

export interface EngineResult {
  itinerary: Itinerary;
  /** Engine that produced the final, validated itinerary (survives failover). */
  engineUsed: EngineId;
  model: string;
  usage: EngineUsage;
  /** True only when the deterministic mock served the request (FR-012 banner). */
  demoMode: boolean;
}

/**
 * Partial snapshot pushed to the client as the itinerary streams. Only *completed*
 * day plans are emitted, so every `days[]` entry is schema-valid on its own.
 */
export type PartialItinerary = Partial<Omit<Itinerary, "days" | "destination">> & {
  destination?: Partial<Itinerary["destination"]>;
  days?: DayPlan[];
};

export interface ItineraryChunk {
  /** 0-based ordinal within this attempt; index 0 marks "nothing forwarded yet". */
  index: number;
  partial: PartialItinerary;
}

export interface GenerateOptions {
  signal?: AbortSignal;
  /** Validation issues from the previous attempt; adapters feed them back to the model. */
  repairIssues?: string[];
}

export interface PlanEngine {
  readonly id: EngineId;
  readonly model: string;
  /**
   * Yields partial itineraries, then returns the validated result.
   * Pre-stream failures throw before the first `yield` (failover-safe).
   */
  generate(
    request: TripRequest,
    options?: GenerateOptions,
  ): AsyncGenerator<ItineraryChunk, EngineResult, void>;
}

/** Consumes a stream, forwarding each chunk (`onChunk`) and returning the result. */
export async function drainEngine(
  stream: AsyncGenerator<ItineraryChunk, EngineResult, void>,
  onChunk?: (chunk: ItineraryChunk) => void,
): Promise<EngineResult> {
  let next = await stream.next();
  while (!next.done) {
    onChunk?.(next.value);
    next = await stream.next();
  }
  return next.value;
}
