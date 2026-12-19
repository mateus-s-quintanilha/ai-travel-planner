import { describe, expect, it } from "vitest";

import { handleGenerate, type GenerateEvent, type TripStore } from "@/app/api/generate/route";
import { buildMockItinerary } from "@/lib/engines/mock";
import {
  EngineError,
  type EngineResult,
  type ItineraryChunk,
  type PlanEngine,
} from "@/lib/engines/types";
import type { GenerationEnd, GenerationParent } from "@/lib/observability/trace";
import type { TripRequest } from "@/lib/schemas/trip";

// T017: a scripted failover chain (gemini rate-limited before any byte, groq serves)
// driven through the real route handler. Only the engine SDK clients are replaced;
// the route, failover loop, planner, validation and tracing run for real.

const body = {
  mode: "known",
  origin: { label: "Berlin, Germany" },
  destination: { city: "Lisbon", country: "Portugal" },
  durationDays: { min: 2, max: 2 },
  budget: { totalMinor: 150000, perPerson: false, strictness: "strict" },
  party: { type: "couple", adults: 2, children: [] },
  pace: "balanced",
  interests: ["food"],
  dietary: [],
};

const request = body as unknown as TripRequest;

interface RecordedSpan {
  name: string;
  model: string;
  level?: GenerationEnd["level"];
  metadata?: Record<string, string | number | boolean>;
}

function recordingParent(): GenerationParent & { spans: RecordedSpan[] } {
  const spans: RecordedSpan[] = [];
  return {
    spans,
    generation(open) {
      const span: RecordedSpan = { name: open.name, model: open.model };
      spans.push(span);
      return {
        end(close) {
          span.level = close.level ?? "DEFAULT";
          span.metadata = close.metadata;
        },
      };
    },
  };
}

function memoryStore(): TripStore & { trips: Map<string, Record<string, unknown>> } {
  const trips = new Map<string, Record<string, unknown>>();
  let counter = 0;
  return {
    trips,
    async start({ requestJson }) {
      const id = `trip_${++counter}`;
      trips.set(id, { requestJson, status: "planning" });
      return id;
    },
    async complete(id, input) {
      trips.set(id, { ...trips.get(id), ...input, status: "completed" });
    },
    async fail(id) {
      trips.set(id, { ...trips.get(id), status: "failed" });
    },
  };
}

async function readEvents(response: Response): Promise<GenerateEvent[]> {
  const text = await response.text();
  return text
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as GenerateEvent);
}

const gemini: PlanEngine = {
  id: "gemini",
  model: "gemini-test-model",
  async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
    throw new EngineError("rate_limited", "Rate limited (429)", { engineId: "gemini" });
  },
};

const groq: PlanEngine = {
  id: "groq",
  model: "groq-test-model",
  async *generate(): AsyncGenerator<ItineraryChunk, EngineResult, void> {
    yield { index: 0, partial: { days: [buildMockItinerary(request).days[0]!] } };
    return {
      itinerary: buildMockItinerary(request),
      engineUsed: "groq",
      model: "groq-test-model",
      usage: { inputTokens: 3, outputTokens: 4, totalTokens: 7, costMilliCents: 12 },
      demoMode: false,
    };
  },
};

describe("failover through POST /api/generate (T017)", () => {
  it("fails over from a rate-limited gemini to groq and traces both attempts", async () => {
    const store = memoryStore();
    const parent = recordingParent();

    const response = await handleGenerate(body, undefined, {
      engines: [gemini, groq],
      store,
      parent,
      flush: async () => {},
      judgeRun: null,
    });

    expect(response.status).toBe(200);
    const events = await readEvents(response);

    expect(events[0]).toEqual({ type: "meta", engineChain: ["gemini", "groq"] });
    expect(events.some((event) => event.type === "error")).toBe(false);

    const done = events.filter((event) => event.type === "done");
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ type: "done", engine: "groq", demoMode: false });

    const [trip] = [...store.trips.values()];
    expect(trip).toMatchObject({ status: "completed", engineUsed: "groq" });

    expect(parent.spans.map((span) => [span.name, span.level])).toEqual([
      ["generate:gemini", "ERROR"],
      ["generate:groq", "DEFAULT"],
    ]);
    expect(parent.spans[0]!.metadata).toMatchObject({ outcome: "error", errorKind: "rate_limited" });
    expect(parent.spans[1]!.metadata).toMatchObject({ outcome: "success" });
  });
});
