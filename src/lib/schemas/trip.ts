// TripCraft AI — shared schema (single source of truth)
// Dropped in from ../tripcraft-ai-docs/trip.schema.ts (Phase 0, HANDOFF.md)
// Used by: planner agent, evaluator agent, UI, eval harness.

import { z } from "zod";

// ---------- Shared primitives ----------

export const GeoPoint = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** Money as integer minor units (cents) — no float rounding bugs. */
export const Money = z.object({
  amountMinor: z.number().int().nonnegative(),
  currency: z.string().length(3).default("EUR"),
});

export const PriceBand = z.enum(["€", "€€", "€€€", "€€€€"]);

// ---------- Trip request (user input) ----------

export const Party = z.object({
  type: z.enum(["solo", "couple", "family", "friends"]),
  adults: z.number().int().min(1),
  /** Ages matter: a 3-year-old vs a 15-year-old changes activities & room config */
  children: z.array(z.object({ age: z.number().int().min(0).max(17) })).default([]),
});

export const TripRequest = z.object({
  mode: z.enum(["known", "inspiration"]), // phase 2 unlocks "inspiration"
  origin: z.object({
    label: z.string(), // "Lisbon, Portugal"
    airportCode: z.string().length(3).optional(), // IATA, resolved server-side
  }),
  destination: z
    .object({
      city: z.string(),
      country: z.string().optional(),
      airportCode: z.string().length(3).optional(),
    })
    .optional(), // absent in inspiration mode
  durationDays: z.object({
    min: z.number().int().min(1).max(30),
    max: z.number().int().min(1).max(30),
  }),
  dateRange: z
    .object({
      earliest: z.string().date(),
      latest: z.string().date(),
    })
    .optional(),
  budget: z.object({
    totalMinor: z.number().int().positive(),
    perPerson: z.boolean().default(false), // family triage: semantics matter!
    strictness: z.enum(["strict", "flexible"]),
  }),
  party: Party,
  pace: z.enum(["relaxed", "balanced", "packed"]).default("balanced"),
  interests: z.array(z.string()).default([]), // free-form: "food", "art nouveau"…
  dietary: z.array(z.string()).default([]), // vegetarian, halal, allergies…
});

// ---------- Planner output (the itinerary) ----------

export const Activity = z.object({
  name: z.string(),
  type: z.enum([
    "sightseeing", "museum", "outdoor", "food", "nightlife",
    "shopping", "beach", "daytrip", "transport", "other",
  ]),
  geo: GeoPoint, // enables clustering checks + map pins
  neighborhood: z.string(),
  timeSlot: z.enum(["morning", "afternoon", "evening"]),
  durationMin: z.number().int().min(15).max(600),
  estCostMinor: z.number().int().nonnegative().default(0),
  openingHours: z.string().optional(), // "Tue–Sun 9:00–18:00, closed Mon"
  bookingRequired: z.boolean().default(false),
  kidFriendly: z.boolean().default(true),
  description: z.string(),
  tip: z.string().optional(), // "buy tickets online, skip the line"
});

export const Meal = z.object({
  type: z.enum(["breakfast", "lunch", "dinner"]),
  suggestion: z.string(), // place or dish
  dishToTry: z.string().optional(), // "pastel de nata" — local food
  priceBand: PriceBand,
  geo: GeoPoint,
  nearActivityId: z.string().optional(), // ties meal to the day's cluster
});

export const DayPlan = z.object({
  dayNumber: z.number().int().min(1),
  date: z.string().date().optional(),
  cluster: z.string(), // ONE neighborhood per day — the anti-zigzag rule
  theme: z.string().optional(), // "Old town & views"
  activities: z.array(Activity).max(6), // hard cap = pace enforcement
  meals: z.array(Meal),
  transitNotes: z.string().optional(), // "metro L2 to Belém, ~25 min"
  walkingKmEstimate: z.number().min(0).max(30),
});

export const LodgingOption = z.object({
  name: z.string(),
  type: z.enum(["hotel", "apartment", "hostel"]),
  neighborhood: z.string(),
  pricePerNightMinor: z.number().int().nonnegative(),
  fitsParty: z.string(), // "family room, sleeps 4"
  rating: z.number().min(0).max(10).optional(),
  deepLink: z.string().url().optional(),
});

export const FlightOption = z.object({
  airline: z.string(),
  originAirport: z.string().length(3),
  destAirport: z.string().length(3),
  departDate: z.string().date(),
  returnDate: z.string().date(),
  pricePerPersonMinor: z.number().int().nonnegative(),
  deepLink: z.string().url().optional(),
  snapshotAt: z.string().datetime(), // prices go stale — show "checked Xh ago"
});

export const Itinerary = z.object({
  revision: z.number().int().min(0).default(0), // bumped by the evaluator loop
  destination: z.object({
    city: z.string(),
    country: z.string(),
    geo: GeoPoint,
    whyRecommended: z.string().optional(), // inspiration mode pitch
  }),
  title: z.string(),
  summary: z.string(),
  flights: z.array(FlightOption).max(3),
  lodging: z.array(LodgingOption).max(3),
  days: z.array(DayPlan).min(1),
  costBreakdown: z.object({
    flightsMinor: z.number().int(),
    lodgingMinor: z.number().int(),
    foodMinor: z.number().int(),
    activitiesMinor: z.number().int(),
    localTransportMinor: z.number().int(),
    totalMinor: z.number().int(),
    currency: z.string().length(3),
  }),
  budgetVerdict: z.object({
    fits: z.boolean(),
    explanation: z.string(), // "€120 over — swap hotel for apartment"
  }),
  practicalNotes: z
    .array(
      z.object({
        kind: z.enum(["visa", "weather", "transport", "money", "safety"]),
        note: z.string(),
      })
    )
    .default([]),
});

// ---------- Evaluator output ----------

export const RubricKey = z.enum([
  "geoClustering", // no zigzag; meals near activities
  "scheduleFeasibility", // opening hours, travel time between stops
  "budgetFit", // costBreakdown vs TripRequest.budget
  "paceFit", // activities/day vs user's pace setting
  "variety", // not 4 museums in a row; kids' needs met
  "localExperience", // real local dishes, not tourist traps
]);

export const EvaluationReport = z.object({
  itineraryRevision: z.number().int(),
  scores: z.array(
    z.object({
      key: RubricKey,
      score: z.number().min(0).max(10),
      rationale: z.string(),
    })
  ),
  overall: z.number().min(0).max(10),
  passed: z.boolean(), // overall >= threshold (e.g. 8)
  issues: z.array(
    z.object({
      severity: z.enum(["critical", "major", "minor"]),
      key: RubricKey,
      dayNumber: z.number().int().optional(),
      description: z.string(),
      /** Actionable instruction fed back to the planner — drives the revision */
      fix: z.string(),
    })
  ),
});

// ---------- Inferred types (single source for the whole app) ----------

export type TripRequest = z.infer<typeof TripRequest>;
export type Itinerary = z.infer<typeof Itinerary>;
export type EvaluationReport = z.infer<typeof EvaluationReport>;
export type DayPlan = z.infer<typeof DayPlan>;
