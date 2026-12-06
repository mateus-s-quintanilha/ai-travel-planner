// Pure presentation helpers for the itinerary components. Kept out of the
// components so the honesty rules (demo banner, provenance, estimate labels)
// can be unit-tested without a DOM.

import type { EngineId } from "@/lib/env";

/** Exact copy from contracts/api.md — the banner is a product promise, not a style. */
export const DEMO_BANNER_TEXT =
  "Demo itinerary — generated offline (all AI engines rate-limited)";

export const ESTIMATE_LABEL = "estimate";

export const ESTIMATE_TOOLTIP =
  "Planning estimate from Phase 1 (no live pricing). Check the provider before booking.";

const ENGINE_LABELS: Record<EngineId, string> = {
  gemini: "Gemini",
  groq: "Groq",
  mock: "Demo engine (offline)",
};

/**
 * Google Maps search link for a place, scoped to the trip's city so a generic
 * name ("Café Central") resolves to the right one. No API key needed.
 */
export function mapsSearchUrl(name: string, city?: string): string {
  const query = [name, city].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * Kiwi.com deep search for one route and date pair (documented format:
 * kiwi.com/deep?from=&to=&departure=&return=). The planner's `deepLink` is often
 * just the airline homepage, so the Book link is built from the flight's own
 * airports and dates instead.
 */
export function flightSearchUrl(input: {
  originAirport: string;
  destAirport: string;
  departDate: string;
  returnDate: string;
}): string {
  const params = new URLSearchParams({
    from: input.originAirport,
    to: input.destAirport,
    departure: input.departDate,
    return: input.returnDate,
  });
  return `https://www.kiwi.com/deep?${params.toString()}`;
}

/** Booking.com search for a named stay, filtered to the check-in and check-out dates when known. */
export function lodgingSearchUrl(input: {
  name: string;
  city?: string;
  checkIn?: string;
  checkOut?: string;
}): string {
  const params = new URLSearchParams({
    ss: [input.name, input.city].filter(Boolean).join(", "),
  });
  if (input.checkIn && input.checkOut) {
    params.set("checkin", input.checkIn);
    params.set("checkout", input.checkOut);
  }
  return `https://www.booking.com/searchresults.html?${params.toString()}`;
}

export function engineLabel(engine: string): string {
  return ENGINE_LABELS[engine as EngineId] ?? engine;
}

/**
 * A live `done` frame carries `demoMode: true`; a re-opened stored trip only
 * carries `engineUsed: "mock"`. Both must show the banner (FR-012).
 */
export function isDemoMode(input: {
  demoMode?: boolean;
  engineUsed?: string | null;
}): boolean {
  return input.demoMode === true || input.engineUsed === "mock";
}

/** "90" → "1h 30m", "45" → "45 min". */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** A day's ISO date (`2026-06-03`) as "Wed 3 Jun"; unparseable input is returned untouched. */
export function formatDayDate(date: string | undefined): string | null {
  if (!date) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(parsed);
}

export interface DayTabSummary {
  dayNumber: number;
  /** "Day 1" */
  kicker: string;
  /** Theme when the planner wrote one, otherwise the day's neighbourhood. */
  title: string;
  /** Date when known, otherwise the walking distance. */
  meta: string;
}

export function dayTabSummary(day: {
  dayNumber: number;
  theme?: string;
  cluster: string;
  date?: string;
  walkingKmEstimate: number;
}): DayTabSummary {
  return {
    dayNumber: day.dayNumber,
    kicker: `Day ${day.dayNumber}`,
    title: day.theme ?? day.cluster,
    meta: formatDayDate(day.date) ?? `${day.walkingKmEstimate.toFixed(1)} km on foot`,
  };
}

export interface CostRow {
  key:
    | "flights"
    | "lodging"
    | "food"
    | "activities"
    | "localTransport"
    | "total";
  label: string;
  amountMinor: number;
  /** Flights and lodging are never live prices in Phase 1 (FR-008). */
  estimate: boolean;
}

/**
 * Itemised rows for the cost card, always in the contract's order and always
 * including zero lines so the reader can see a component is missing rather
 * than merely absent from the list (FR-015).
 */
export function costRows(breakdown: {
  flightsMinor: number;
  lodgingMinor: number;
  foodMinor: number;
  activitiesMinor: number;
  localTransportMinor: number;
  totalMinor: number;
}): CostRow[] {
  return [
    { key: "flights", label: "Flights", amountMinor: breakdown.flightsMinor, estimate: true },
    { key: "lodging", label: "Lodging", amountMinor: breakdown.lodgingMinor, estimate: true },
    { key: "food", label: "Food", amountMinor: breakdown.foodMinor, estimate: false },
    { key: "activities", label: "Activities", amountMinor: breakdown.activitiesMinor, estimate: false },
    {
      key: "localTransport",
      label: "Local transport",
      amountMinor: breakdown.localTransportMinor,
      estimate: false,
    },
    { key: "total", label: "Total", amountMinor: breakdown.totalMinor, estimate: false },
  ];
}

/** Share of the total, 0–100, integer-safe; 0 when the total is not positive. */
export function sharePercent(amountMinor: number, totalMinor: number): number {
  if (totalMinor <= 0) return 0;
  return Math.round((amountMinor / totalMinor) * 100);
}
