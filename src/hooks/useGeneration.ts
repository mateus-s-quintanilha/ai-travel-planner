"use client";

// TripCraft AI — client side of the generation stream (Phase 1, task T014).
//
// `streamGeneration` reads the newline-delimited JSON frames POST /api/generate
// emits (meta → partial* → done | error) and yields them as typed events. A stream
// that stops before `done`/`error` is reported as `midstream_interrupted`, which is
// exactly the contract's failure for a partial that never completed (api.md § 2).
//
// `generationReducer` turns those events into `{ meta, partialItinerary, result,
// error }` state and never clears the submitted request, so a retry resubmits the
// form data the user already typed (FR-018).
//
// The parsing layers are exported as plain functions: the project runs its tests in
// the node environment, so only the thin `useGeneration` wrapper touches React.

import { useCallback, useEffect, useReducer, useRef } from "react";

import type { EngineId } from "@/lib/env";
import type { PartialItinerary } from "@/lib/engines/types";
import {
  GENERATE_ERROR_CODES,
  type GenerateErrorCode,
  type GenerateEvent,
} from "@/lib/generate-contract";
import type { TripRequest } from "@/lib/schemas/trip";

export const GENERATE_ENDPOINT = "/api/generate";

export const MIDSTREAM_MESSAGE =
  "The plan stream ended before the itinerary was complete. Your trip details are safe — try again.";

// ---------- State ----------

/** Failure codes: the server's contract codes plus transport failures the client owns. */
export type GenerationFailureCode = GenerateErrorCode | "network_error" | "http_error" | "invalid_response";

export interface GenerationFailure {
  code: GenerationFailureCode;
  message: string;
}

/** Provenance of the stored trip, as carried by the `done` frame. */
export type GenerationResult = Omit<Extract<GenerateEvent, { type: "done" }>, "type">;

export type GenerationStatus = "idle" | "streaming" | "done" | "error";

export interface GenerationState {
  status: GenerationStatus;
  /** The request driving this state; retained on failure so retry needs no re-entry (FR-018). */
  request: TripRequest | null;
  /** Chain announced by the `meta` frame — the UI shows which engines are in play. */
  engineChain: EngineId[];
  /** Latest itinerary snapshot; every `days[]` entry is schema-valid on its own. */
  partialItinerary: PartialItinerary | null;
  result: GenerationResult | null;
  error: GenerationFailure | null;
}

export type GenerationAction =
  | { type: "start"; request: TripRequest }
  | { type: "event"; event: GenerateEvent }
  | { type: "fail"; error: GenerationFailure }
  | { type: "reset" };

export const initialGenerationState: GenerationState = {
  status: "idle",
  request: null,
  engineChain: [],
  partialItinerary: null,
  result: null,
  error: null,
};

export function generationReducer(state: GenerationState, action: GenerationAction): GenerationState {
  switch (action.type) {
    case "start":
      // A new run drops the previous outcome but keeps nothing from it — the request
      // is the only thing carried forward, and only until this run replaces it.
      return { ...initialGenerationState, status: "streaming", request: action.request };
    case "reset":
      return initialGenerationState;
    case "fail":
      return { ...state, status: "error", error: action.error };
    case "event":
      return applyEvent(state, action.event);
    default:
      return state;
  }
}

function applyEvent(state: GenerationState, event: GenerateEvent): GenerationState {
  // `done` and `error` are terminal: a late frame cannot overwrite the outcome or
  // erase a partial the user is already looking at.
  if (state.status === "done" || state.status === "error") return state;

  switch (event.type) {
    case "meta":
      return { ...state, engineChain: event.engineChain };
    case "partial":
      return { ...state, partialItinerary: event.data };
    case "done":
      return {
        ...state,
        status: "done",
        result: {
          tripId: event.tripId,
          engine: event.engine,
          costMilliCents: event.costMilliCents,
          demoMode: event.demoMode,
        },
        error: null,
      };
    case "error":
      // Keep `request` and `partialItinerary`: the retry action resubmits the same
      // form data, and the arrived days stay visible next to the error (FR-018).
      return { ...state, status: "error", error: { code: event.code, message: event.message } };
    default:
      return state;
  }
}

// ---------- Parsing ----------

export class StreamProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StreamProtocolError";
  }
}

export class GenerationStreamError extends Error {
  readonly code: GenerationFailureCode;

  constructor(code: GenerationFailureCode, message: string) {
    super(message);
    this.name = "GenerationStreamError";
    this.code = code;
  }
}

export function isGenerateErrorCode(value: unknown): value is GenerateErrorCode {
  return typeof value === "string" && (GENERATE_ERROR_CODES as readonly string[]).includes(value);
}

/** Structural check for one decoded frame; malformed frames never reach the reducer. */
export function isGenerateEvent(value: unknown): value is GenerateEvent {
  if (typeof value !== "object" || value === null) return false;
  const event = value as Record<string, unknown>;

  switch (event.type) {
    case "meta":
      return (
        Array.isArray(event.engineChain) && event.engineChain.every((id) => typeof id === "string")
      );
    case "partial":
      return typeof event.data === "object" && event.data !== null;
    case "done":
      return (
        typeof event.tripId === "string" &&
        typeof event.engine === "string" &&
        typeof event.costMilliCents === "number" &&
        typeof event.demoMode === "boolean"
      );
    case "error":
      return isGenerateErrorCode(event.code) && typeof event.message === "string";
    default:
      return false;
  }
}

/** Decodes one NDJSON line; blank lines are padding, anything else must be an event. */
export function parseEventLine(line: string): GenerateEvent | null {
  const trimmed = line.trim();
  if (trimmed.length === 0) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new StreamProtocolError("Stream line was not valid JSON");
  }
  if (!isGenerateEvent(parsed)) {
    throw new StreamProtocolError("Stream line was not a generation event");
  }
  return parsed;
}

/**
 * Splits a byte stream into NDJSON lines. Chunks can split a line or a multi-byte
 * character, so the decoder and the buffer both carry state across boundaries.
 */
export async function* readNdjsonLines(
  body: AsyncIterable<Uint8Array>,
): AsyncGenerator<string, void, void> {
  const decoder = new TextDecoder();
  let buffer = "";

  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline = buffer.indexOf("\n");
    while (newline !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      if (line.trim().length > 0) yield line;
      newline = buffer.indexOf("\n");
    }
  }

  buffer += decoder.decode();
  if (buffer.trim().length > 0) yield buffer;
}

/** Adapts a fetch body to an async iterator explicitly (no reliance on async-iterator support). */
async function* readChunks(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array, void, void> {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value) yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

// ---------- Transport ----------

export interface StreamGenerationOptions {
  signal?: AbortSignal;
  /** Injected for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  endpoint?: string;
}

/**
 * POSTs the request and yields every frame. Transport failures (offline, non-2xx,
 * missing body) throw `GenerationStreamError`; a stream that just stops yields a
 * `midstream_interrupted` error frame, because partial content already reached the UI.
 */
export async function* streamGeneration(
  request: TripRequest,
  options: StreamGenerationOptions = {},
): AsyncGenerator<GenerateEvent, void, void> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const response = await postGeneration(fetchImpl, request, options);
  if (!response.ok) throw await httpFailure(response);
  if (!response.body) {
    throw new GenerationStreamError("invalid_response", "Generation response had no body");
  }

  for await (const line of readNdjsonLines(readChunks(response.body))) {
    let event: GenerateEvent | null;
    try {
      event = parseEventLine(line);
    } catch (caught) {
      yield {
        type: "error",
        code: "midstream_interrupted",
        message: `The plan stream was malformed: ${errorMessage(caught)}`,
      };
      return;
    }
    if (!event) continue;

    yield event;
    if (event.type === "done" || event.type === "error") return;
  }

  yield { type: "error", code: "midstream_interrupted", message: MIDSTREAM_MESSAGE };
}

async function postGeneration(
  fetchImpl: typeof fetch,
  request: TripRequest,
  options: StreamGenerationOptions,
): Promise<Response> {
  try {
    return await fetchImpl(options.endpoint ?? GENERATE_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/x-ndjson" },
      body: JSON.stringify(request),
      signal: options.signal,
    });
  } catch (caught) {
    // A deliberate cancel is not an error state — let it propagate untouched.
    if (isAbortError(caught)) throw caught;
    throw new GenerationStreamError(
      "network_error",
      `Could not reach the planner: ${errorMessage(caught)}`,
    );
  }
}

async function httpFailure(response: Response): Promise<GenerationStreamError> {
  const payload = (await response.json().catch(() => undefined)) as
    | { error?: unknown; message?: unknown }
    | undefined;
  const detail =
    typeof payload?.message === "string"
      ? payload.message
      : typeof payload?.error === "string"
        ? payload.error
        : `HTTP ${response.status}`;

  // 400 is the contract's request-validation rejection; everything else is transport.
  return new GenerationStreamError(
    response.status === 400 ? "validation_failed" : "http_error",
    `Generation request failed (${detail})`,
  );
}

export function toGenerationFailure(caught: unknown): GenerationFailure {
  if (caught instanceof GenerationStreamError) {
    return { code: caught.code, message: caught.message };
  }
  return { code: "invalid_response", message: errorMessage(caught) };
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unknown generation failure";
}

// ---------- Hook ----------

export interface UseGenerationOptions {
  endpoint?: string;
  /** Injected for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
}

export interface UseGeneration {
  state: GenerationState;
  /** Starts a run; ignored while one is already streaming (no duplicate submit). */
  start: (request: TripRequest) => Promise<void>;
  /** Resubmits the request that failed; a no-op when nothing was submitted. */
  retry: () => Promise<void>;
  reset: () => void;
}

export function useGeneration(options: UseGenerationOptions = {}): UseGeneration {
  const [state, dispatch] = useReducer(generationReducer, initialGenerationState);
  const requestRef = useRef<TripRequest | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0);

  const { endpoint, fetchImpl } = options;

  const run = useCallback(
    async (request: TripRequest) => {
      if (abortRef.current) return;

      const controller = new AbortController();
      abortRef.current = controller;
      const runId = ++runRef.current;
      requestRef.current = request;
      dispatch({ type: "start", request });

      try {
        const events = streamGeneration(request, {
          signal: controller.signal,
          endpoint,
          fetchImpl,
        });
        for await (const event of events) {
          if (runRef.current !== runId) return;
          dispatch({ type: "event", event });
        }
      } catch (caught) {
        if (runRef.current !== runId) return;
        // Cancelling or unmounting leaves the request in place for the next attempt.
        if (isAbortError(caught)) return;
        dispatch({ type: "fail", error: toGenerationFailure(caught) });
      } finally {
        if (runRef.current === runId) abortRef.current = null;
      }
    },
    [endpoint, fetchImpl],
  );

  const start = useCallback((request: TripRequest) => run(request), [run]);

  const retry = useCallback(() => {
    const request = requestRef.current;
    return request ? run(request) : Promise.resolve();
  }, [run]);

  const reset = useCallback(() => {
    runRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    requestRef.current = null;
    dispatch({ type: "reset" });
  }, []);

  // Abort an in-flight stream when the component goes away.
  useEffect(
    () => () => {
      runRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    },
    [],
  );

  return { state, start, retry, reset };
}
