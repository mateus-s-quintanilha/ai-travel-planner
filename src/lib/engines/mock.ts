// TripCraft AI — deterministic MockProvider (Phase 1, task T005).
// Serves a schema-valid Lisbon itinerary with no network calls, so CI, evals and
// local dev run at $0. The output depends only on the request (hash-seeded), so the
// same request always yields the same itinerary.
// Corruption knobs let the repair loop (T008) and failover (T010) be tested.

import type { EngineId } from "@/lib/env";
import { recomputeCostBreakdown, computeBudgetVerdict } from "@/lib/budget/math";
import type { DayPlan, Itinerary, TripRequest } from "@/lib/schemas/trip";

import type {
  EngineResult,
  GenerateOptions,
  ItineraryChunk,
  PlanEngine,
} from "@/lib/engines/types";

export interface MockProviderOptions {
  /** Artificial delay per day chunk. Defaults to 0 (tests and CI). */
  latencyMs?: number;
  /** The first N `generate` calls return a schema-invalid itinerary. */
  corruptFirstAttempts?: number;
}

const MODEL = "deterministic-mock";

/** FNV-1a hash of the request, so identical requests get identical output. */
export function hashRequest(request: TripRequest): number {
  const text = JSON.stringify(request);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

const NEIGHBORHOODS = [
  { name: "Alfama", lat: 38.7115, lng: -9.1299 },
  { name: "Baixa", lat: 38.7105, lng: -9.1393 },
  { name: "Belém", lat: 38.6916, lng: -9.2160 },
  { name: "Chiado", lat: 38.7101, lng: -9.1424 },
];

const ACTIVITY_TEMPLATES = [
  { name: "São Jorge Castle", type: "sightseeing", cost: 1000, slot: "morning" },
  { name: "Tram 28 ride", type: "sightseeing", cost: 300, slot: "afternoon" },
  { name: "Time Out Market tasting", type: "food", cost: 1500, slot: "evening" },
  { name: "Azulejo walking tour", type: "other", cost: 2000, slot: "morning" },
  { name: "Miradouro viewpoint stroll", type: "outdoor", cost: 0, slot: "afternoon" },
  { name: "Ginjinha tasting", type: "food", cost: 500, slot: "evening" },
] as const;

const PRICE_BANDS = ["€", "€€"] as const;

/** Builds one day deterministically from the seed and the day index. */
function buildDay(seed: number, dayIndex: number): DayPlan {
  const area = NEIGHBORHOODS[(seed + dayIndex) % NEIGHBORHOODS.length];
  const count = 2 + ((seed >>> dayIndex) % 3); // 2–4 activities per day
  const activities = Array.from({ length: count }, (_, i) => {
    const tpl = ACTIVITY_TEMPLATES[(seed + dayIndex + i) % ACTIVITY_TEMPLATES.length];
    return {
      name: tpl.name,
      type: tpl.type,
      geo: { lat: area.lat, lng: area.lng },
      neighborhood: area.name,
      timeSlot: tpl.slot,
      durationMin: 90,
      estCostMinor: tpl.cost,
      bookingRequired: false,
      kidFriendly: true,
      description: `${tpl.name} in ${area.name}.`,
    };
  });
  return {
    dayNumber: dayIndex + 1,
    cluster: area.name,
    theme: `${area.name} highlights`,
    activities,
    meals: [
      {
        type: "lunch",
        suggestion: `Local lunch in ${area.name}`,
        dishToTry: "Bifana",
        priceBand: PRICE_BANDS[(seed + dayIndex) % PRICE_BANDS.length],
        geo: { lat: area.lat, lng: area.lng },
      },
    ],
    walkingKmEstimate: 4,
  };
}

/** Builds a complete itinerary for the request, with costs and verdict recomputed. */
export function buildMockItinerary(request: TripRequest): Itinerary {
  const seed = hashRequest(request);
  const dayCount = request.durationDays.max;
  const days = Array.from({ length: dayCount }, (_, i) => buildDay(seed, i));

  const draft = {
    revision: 0,
    destination: {
      city: "Lisbon",
      country: "Portugal",
      geo: { lat: 38.7223, lng: -9.1393 },
    },
    title: `${dayCount} days in Lisbon`,
    summary: `A ${dayCount}-day Lisbon plan built around one neighborhood per day.`,
    flights: [],
    lodging: [],
    days,
    costBreakdown: {
      flightsMinor: 0,
      lodgingMinor: 0,
      foodMinor: 0,
      activitiesMinor: 0,
      localTransportMinor: 0,
      totalMinor: 0,
      currency: "EUR",
    },
    budgetVerdict: { fits: true, explanation: "" },
    practicalNotes: [],
  };

  const costBreakdown = recomputeCostBreakdown(draft, request);
  const budgetVerdict = computeBudgetVerdict(costBreakdown, request);
  return { ...draft, costBreakdown, budgetVerdict };
}

export class MockProvider implements PlanEngine {
  readonly id: EngineId = "mock";
  readonly model = MODEL;
  private readonly latencyMs: number;
  private remainingCorruptions: number;

  constructor(options: MockProviderOptions = {}) {
    this.latencyMs = options.latencyMs ?? 0;
    this.remainingCorruptions = options.corruptFirstAttempts ?? 0;
  }

  async *generate(
    request: TripRequest,
    options: GenerateOptions = {},
  ): AsyncGenerator<ItineraryChunk, EngineResult, void> {
    const shouldCorrupt = this.remainingCorruptions > 0;
    if (shouldCorrupt) this.remainingCorruptions -= 1;

    const itinerary = buildMockItinerary(request);
    const days = shouldCorrupt ? corrupt(itinerary.days) : itinerary.days;

    let index = 0;
    for (const day of days) {
      if (options.signal?.aborted) {
        throw new DOMException("Generation aborted", "AbortError");
      }
      if (this.latencyMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.latencyMs));
      }
      yield { index, partial: { days: [day] } };
      index += 1;
    }

    const result = shouldCorrupt ? { ...itinerary, days } : itinerary;
    return {
      itinerary: result,
      engineUsed: "mock",
      model: MODEL,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, costMilliCents: 0 },
      demoMode: true,
    };
  }
}

/** Breaks the first day so the output fails the schema (activities over the cap of 6). */
function corrupt(days: DayPlan[]): DayPlan[] {
  const [first, ...rest] = days;
  const template = first.activities[0];
  const overfull = Array.from({ length: 7 }, () => template);
  return [{ ...first, activities: overfull }, ...rest];
}
