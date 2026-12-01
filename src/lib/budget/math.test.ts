import { describe, expect, it } from "vitest";

import {
  MEAL_BAND_ESTIMATE_MINOR,
  computeBudgetVerdict,
  recomputeCostBreakdown,
} from "@/lib/budget/math";
import type { PriceBand, TripRequest } from "@/lib/schemas/trip";
import type { z } from "zod";

const geo = { lat: 38.7, lng: -9.1 };

const activity = (estCostMinor: number) => ({
  name: "A",
  type: "museum" as const,
  geo,
  neighborhood: "Alfama",
  timeSlot: "morning" as const,
  durationMin: 60,
  estCostMinor,
  bookingRequired: false,
  kidFriendly: true,
  description: "d",
});

const day = (activities: number[], priceBands: z.infer<typeof PriceBand>[] = []) => ({
  dayNumber: 1,
  cluster: "Alfama",
  activities: activities.map(activity),
  meals: priceBands.map((priceBand) => ({
    type: "lunch" as const,
    suggestion: "s",
    priceBand,
    geo,
  })),
  walkingKmEstimate: 3,
});

const flight = (pricePerPersonMinor: number) => ({
  airline: "TP",
  originAirport: "LIS",
  destAirport: "CDG",
  departDate: "2026-11-10",
  returnDate: "2026-11-17",
  pricePerPersonMinor,
  snapshotAt: "2026-11-01T10:00:00Z",
});

const lodging = (pricePerNightMinor: number) => ({
  name: "H",
  type: "hotel" as const,
  neighborhood: "Baixa",
  pricePerNightMinor,
  fitsParty: "room",
});

const request = (overrides: {
  totalMinor?: number;
  perPerson?: boolean;
  strictness?: "strict" | "flexible";
  adults?: number;
  children?: number[];
}): Pick<TripRequest, "budget" | "party"> => ({
  budget: {
    totalMinor: overrides.totalMinor ?? 150000,
    perPerson: overrides.perPerson ?? false,
    strictness: overrides.strictness ?? "strict",
  },
  party: {
    type: "family",
    adults: overrides.adults ?? 2,
    children: (overrides.children ?? [4]).map((age) => ({ age })),
  },
});

describe("recomputeCostBreakdown", () => {
  it("multiplies per-person items by the number of travelers", () => {
    const itinerary = {
      flights: [flight(10000)],
      lodging: [lodging(8000)],
      days: [day([2000, 1000], ["€"]), day([500])],
    };
    const breakdown = recomputeCostBreakdown(itinerary, request({ adults: 2, children: [4] }));
    // 3 travelers
    expect(breakdown.flightsMinor).toBe(30000);
    // 1 night (2 days)
    expect(breakdown.lodgingMinor).toBe(8000);
    expect(breakdown.activitiesMinor).toBe((2000 + 1000 + 500) * 3);
    expect(breakdown.foodMinor).toBe(MEAL_BAND_ESTIMATE_MINOR["€"] * 3);
    expect(breakdown.localTransportMinor).toBe(0);
    expect(breakdown.currency).toBe("EUR");
  });

  it("satisfies the exact-sum property: total equals the sum of the parts", () => {
    const itinerary = {
      flights: [flight(12345)],
      lodging: [lodging(9876)],
      days: [day([111, 222, 333], ["€", "€€"]), day([444], ["€€€€"]), day([])],
    };
    const b = recomputeCostBreakdown(itinerary, request({ adults: 3, children: [] }));
    expect(b.totalMinor).toBe(
      b.flightsMinor + b.lodgingMinor + b.foodMinor + b.activitiesMinor + b.localTransportMinor,
    );
    expect(Number.isInteger(b.totalMinor)).toBe(true);
  });

  it("returns zeros for an empty itinerary with no flights or lodging", () => {
    const b = recomputeCostBreakdown(
      { flights: [], lodging: [], days: [day([])] },
      request({}),
    );
    expect(b.totalMinor).toBe(0);
    expect(b.lodgingMinor).toBe(0);
  });

  it("charges no lodging for a single-day trip", () => {
    const b = recomputeCostBreakdown(
      { flights: [], lodging: [lodging(8000)], days: [day([])] },
      request({}),
    );
    expect(b.lodgingMinor).toBe(0);
  });
});

describe("computeBudgetVerdict", () => {
  const breakdown = (totalMinor: number) => ({
    totalMinor,
    flightsMinor: 0,
    lodgingMinor: 0,
    foodMinor: 0,
    activitiesMinor: 0,
    localTransportMinor: 0,
    currency: "EUR",
  });

  it("treats a total budget as the whole party budget", () => {
    const v = computeBudgetVerdict(breakdown(150000), request({ totalMinor: 150000 }));
    expect(v.fits).toBe(true);
  });

  it("multiplies a per-person budget by the number of travelers", () => {
    // €500 per person × 3 travelers = €1,500
    const req = request({ totalMinor: 50000, perPerson: true, adults: 2, children: [4] });
    expect(computeBudgetVerdict(breakdown(150000), req).fits).toBe(true);
    expect(computeBudgetVerdict(breakdown(150001), req).fits).toBe(false);
  });

  it("strict: fits only when total is at or under budget", () => {
    const req = request({ totalMinor: 100000, strictness: "strict" });
    expect(computeBudgetVerdict(breakdown(100000), req).fits).toBe(true);
    expect(computeBudgetVerdict(breakdown(100001), req).fits).toBe(false);
  });

  it("flexible: allows up to 110% of budget", () => {
    const req = request({ totalMinor: 100000, strictness: "flexible" });
    expect(computeBudgetVerdict(breakdown(110000), req).fits).toBe(true);
    expect(computeBudgetVerdict(breakdown(110001), req).fits).toBe(false);
  });

  it("explanation states the real numbers when over budget", () => {
    const req = request({ totalMinor: 100000, strictness: "strict" });
    const v = computeBudgetVerdict(breakdown(120000), req);
    expect(v.explanation).toContain("€1,200.00");
    expect(v.explanation).toContain("€200.00 over");
  });

  it("zero-total itinerary fits any positive budget", () => {
    expect(computeBudgetVerdict(breakdown(0), request({})).fits).toBe(true);
  });
});
