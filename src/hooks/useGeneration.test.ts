import { describe, expect, it } from "vitest";

import {
  GENERATE_ENDPOINT,
  GenerationStreamError,
  StreamProtocolError,
  generationReducer,
  initialGenerationState,
  isGenerateEvent,
  parseEventLine,
  readNdjsonLines,
  streamGeneration,
  toGenerationFailure,
  type GenerationState,
} from "@/hooks/useGeneration";
import type { GenerateEvent } from "@/lib/generate-contract";
import type { TripRequest } from "@/lib/schemas/trip";

const request: TripRequest = {
  mode: "known",
  origin: { label: "London, UK" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 3, max: 3 },
  dateRange: { earliest: "2026-11-10", latest: "2026-11-20" },
  budget: { totalMinor: 150000, perPerson: false, strictness: "strict" },
  party: { type: "couple", adults: 2, children: [] },
  pace: "balanced",
  interests: ["food"],
  dietary: [],
};

const meta: GenerateEvent = { type: "meta", engineChain: ["gemini", "groq", "mock"] };
const partial: GenerateEvent = {
  type: "partial",
  data: { summary: "Three days around the Alfama", days: [] },
};
const done: GenerateEvent = {
  type: "done",
  tripId: "trip_123",
  engine: "groq",
  costMilliCents: 4821,
  demoMode: false,
};
const interrupted: GenerateEvent = {
  type: "error",
  code: "midstream_interrupted",
  message: "The stream stopped after day 2.",
};

const encoder = new TextEncoder();

function frame(event: GenerateEvent): string {
  return `${JSON.stringify(event)}\n`;
}

function streamResponse(chunks: Uint8Array[], init: ResponseInit = {}): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }),
    { status: 200, ...init },
  );
}

function textResponse(text: string, init: ResponseInit = {}): Response {
  return streamResponse([encoder.encode(text)], init);
}

function bodyOf(chunks: Uint8Array[]): AsyncIterable<Uint8Array> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk;
    },
  };
}

type FetchCall = { url: string; init: RequestInit };

/** Fake fetch: `handler` decides the outcome, every call is recorded for assertions. */
function fakeFetch(handler: () => Promise<Response>, calls: FetchCall[] = []): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return handler();
  }) as unknown as typeof fetch;
}

async function collect(events: AsyncGenerator<GenerateEvent, void, void>): Promise<GenerateEvent[]> {
  const received: GenerateEvent[] = [];
  for await (const event of events) received.push(event);
  return received;
}

/** A run already started with `request`; frames are then applied in order. */
function started(): GenerationState {
  return generationReducer(initialGenerationState, { type: "start", request });
}

function replay(events: GenerateEvent[], from: GenerationState = started()) {
  return events.reduce<GenerationState>(
    (state, event) => generationReducer(state, { type: "event", event }),
    from,
  );
}

describe("readNdjsonLines", () => {
  it("reassembles frames split across chunks and flushes a trailing line", async () => {
    const text = `${JSON.stringify(meta)}\n${JSON.stringify(done)}`;
    const bytes = encoder.encode(text);

    const lines: string[] = [];
    for await (const line of readNdjsonLines(
      bodyOf([bytes.slice(0, 7), bytes.slice(7, 45), bytes.slice(45)]),
    )) {
      lines.push(line);
    }

    expect(lines).toEqual([JSON.stringify(meta), JSON.stringify(done)]);
  });

  it("keeps multi-byte characters intact when a chunk splits one", async () => {
    const text = `${JSON.stringify(partial).replace("Three days", "€120 over Three days")}\n`;
    const splitAt = encoder.encode(text.slice(0, text.indexOf("€"))).length + 1;

    const lines: string[] = [];
    for await (const line of readNdjsonLines(
      bodyOf([encoder.encode(text).slice(0, splitAt), encoder.encode(text).slice(splitAt)]),
    )) {
      lines.push(line);
    }

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]).data.summary).toContain("€120 over");
  });

  it("skips blank padding lines", async () => {
    const lines: string[] = [];
    for await (const line of readNdjsonLines(bodyOf([encoder.encode("\n  \n\r\n")]))) {
      lines.push(line);
    }
    expect(lines).toEqual([]);
  });
});

describe("parseEventLine", () => {
  it("parses every frame type", () => {
    expect(parseEventLine(JSON.stringify(meta))).toEqual(meta);
    expect(parseEventLine(JSON.stringify(partial))).toEqual(partial);
    expect(parseEventLine(JSON.stringify(done))).toEqual(done);
    expect(parseEventLine(JSON.stringify(interrupted))).toEqual(interrupted);
    expect(parseEventLine(`${JSON.stringify(done)}\r`)).toEqual(done);
  });

  it("treats blank lines as padding", () => {
    expect(parseEventLine("")).toBeNull();
    expect(parseEventLine("   ")).toBeNull();
  });

  it("rejects a line that is not JSON", () => {
    expect(() => parseEventLine("{not json")).toThrow(StreamProtocolError);
  });

  it("rejects JSON that is not a generation event", () => {
    expect(() => parseEventLine('{"type":"partial"}')).toThrow(StreamProtocolError);
    expect(() => parseEventLine('{"type":"surprise"}')).toThrow(StreamProtocolError);
    expect(isGenerateEvent({ type: "error", code: "weird", message: "x" })).toBe(false);
  });
});

describe("streamGeneration", () => {
  it("posts the request and yields meta, partials, then done", async () => {
    const calls: FetchCall[] = [];
    const events = await collect(
      streamGeneration(request, {
        fetchImpl: fakeFetch(async () => textResponse(frame(meta) + frame(partial) + frame(done)), calls),
      }),
    );

    expect(events).toEqual([meta, partial, done]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(GENERATE_ENDPOINT);
    expect(calls[0].init.method).toBe("POST");
    expect(String(calls[0].init.body)).toContain('"Lisbon"');
  });

  it("reports a stream that stops before done as midstream_interrupted", async () => {
    const events = await collect(
      streamGeneration(request, {
        fetchImpl: fakeFetch(async () => textResponse(frame(meta) + frame(partial))),
      }),
    );

    expect(events.slice(0, -1)).toEqual([meta, partial]);
    expect(events.at(-1)).toMatchObject({ type: "error", code: "midstream_interrupted" });
  });

  it("stops reading after a terminal error frame", async () => {
    const events = await collect(
      streamGeneration(request, {
        fetchImpl: fakeFetch(async () => textResponse(frame(meta) + frame(interrupted) + frame(done))),
      }),
    );

    expect(events).toEqual([meta, interrupted]);
  });

  it("maps a 400 rejection onto validation_failed", async () => {
    const response = Response.json({ error: "invalid_request" }, { status: 400 });
    await expect(
      collect(streamGeneration(request, { fetchImpl: fakeFetch(async () => response) })),
    ).rejects.toMatchObject({ code: "validation_failed" });
  });

  it("maps a 500 onto http_error", async () => {
    const response = new Response("boom", { status: 500 });
    await expect(
      collect(streamGeneration(request, { fetchImpl: fakeFetch(async () => response) })),
    ).rejects.toMatchObject({ code: "http_error", message: expect.stringContaining("500") });
  });

  it("maps a fetch rejection onto network_error", async () => {
    const fetchImpl = fakeFetch(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(collect(streamGeneration(request, { fetchImpl }))).rejects.toMatchObject({
      code: "network_error",
    });
  });

  it("propagates an abort instead of turning it into an error state", async () => {
    const abort = Object.assign(new Error("The operation was aborted"), { name: "AbortError" });
    const fetchImpl = fakeFetch(async () => {
      throw abort;
    });
    await expect(collect(streamGeneration(request, { fetchImpl }))).rejects.toBe(abort);
  });

  it("turns a malformed frame into a midstream error event", async () => {
    const events = await collect(
      streamGeneration(request, {
        fetchImpl: fakeFetch(async () => textResponse(frame(meta) + "{oops\n")),
      }),
    );

    expect(events.at(-1)).toMatchObject({ type: "error", code: "midstream_interrupted" });
    expect(events.at(-1)).toHaveProperty("message", expect.stringContaining("malformed"));
  });
});

describe("generationReducer", () => {
  it("starts streaming with the submitted request", () => {
    const state = generationReducer(initialGenerationState, { type: "start", request });

    expect(state.status).toBe("streaming");
    expect(state.request).toBe(request);
    expect(state.partialItinerary).toBeNull();
    expect(state.error).toBeNull();
  });

  it("records the announced chain and the latest partial snapshot", () => {
    const state = replay([meta, partial]);

    expect(state.status).toBe("streaming");
    expect(state.engineChain).toEqual(["gemini", "groq", "mock"]);
    expect(state.partialItinerary).toEqual(partial.type === "partial" ? partial.data : null);
  });

  it("settles on done with provenance", () => {
    const state = replay([meta, partial, done]);

    expect(state.status).toBe("done");
    expect(state.result).toEqual({
      tripId: "trip_123",
      engine: "groq",
      costMilliCents: 4821,
      demoMode: false,
    });
    expect(state.error).toBeNull();
  });

  it("retains the request and arrived days on an error frame (FR-018)", () => {
    const state = replay([meta, partial, interrupted]);

    expect(state.status).toBe("error");
    expect(state.error).toEqual({ code: "midstream_interrupted", message: interrupted.type === "error" ? interrupted.message : "" });
    expect(state.partialItinerary).toEqual(partial.type === "partial" ? partial.data : null);
    // Identity, not just equality: retry resubmits exactly what the user submitted.
    expect(state.request).toBe(request);
  });

  it("keeps the submitted request when the run fails before any frame", () => {
    const started = generationReducer(initialGenerationState, { type: "start", request });
    const failed = generationReducer(started, {
      type: "fail",
      error: { code: "network_error", message: "offline" },
    });

    expect(failed.status).toBe("error");
    expect(failed.error).toEqual({ code: "network_error", message: "offline" });
    expect(failed.request).toBe(request);
  });

  it("ignores frames after a terminal outcome", () => {
    const finished = replay([meta, partial, done]);
    const latePartial = generationReducer(finished, { type: "event", event: partial });
    const lateError = generationReducer(finished, { type: "event", event: interrupted });
    const afterError = replay([partial, interrupted, done]);

    expect(latePartial).toBe(finished);
    expect(lateError).toBe(finished);
    expect(afterError.result).toBeNull();
  });

  it("reset returns to the idle state", () => {
    const started = generationReducer(initialGenerationState, { type: "start", request });
    expect(generationReducer(started, { type: "reset" })).toEqual(initialGenerationState);
  });
});

describe("toGenerationFailure", () => {
  it("keeps the transport code of a stream error", () => {
    expect(toGenerationFailure(new GenerationStreamError("http_error", "HTTP 502"))).toEqual({
      code: "http_error",
      message: "HTTP 502",
    });
  });

  it("falls back to invalid_response for unexpected throws", () => {
    expect(toGenerationFailure(new Error("Cannot read properties"))).toEqual({
      code: "invalid_response",
      message: "Cannot read properties",
    });
  });
});
