// Deterministic budget math. The model's own cost numbers are never trusted:
// the planner output is overwritten with values recomputed here (research R7).
// All money is integer minor units (cents).

import type { Itinerary, PriceBand, TripRequest } from "@/lib/schemas/trip";
import type { z } from "zod";

export type CostBreakdown = Itinerary["costBreakdown"];
export type BudgetVerdict = Itinerary["budgetVerdict"];

type PriceBandValue = z.infer<typeof PriceBand>;

/** Flexible budgets may run this far over the entered amount (110%). */
const FLEXIBLE_MARGIN_PERCENT = 110;

/**
 * Planning estimate of one meal per person, by price band. The schema only
 * carries the band, not an amount, so these numbers are assumptions.
 */
export const MEAL_BAND_ESTIMATE_MINOR: Record<PriceBandValue, number> = {
  "€": 1000,
  "€€": 2000,
  "€€€": 3500,
  "€€€€": 6000,
};

const CURRENCY = "EUR";

/** Everyone who travels, children included. */
export function travelerCount(party: TripRequest["party"]): number {
  return party.adults + party.children.length;
}

/**
 * Recompute every line of the cost breakdown from the itinerary's line items.
 * Assumptions:
 * - Activity and flight prices are per person and multiplied by travelers.
 * - Lodging is the first option, priced per night (days - 1, minimum 0).
 * - Flights use the first option, priced per person one way to the trip.
 * - Local transport has no price in the schema, so it is 0 for now.
 */
export function recomputeCostBreakdown(
  itinerary: Pick<Itinerary, "days" | "flights" | "lodging">,
  request: Pick<TripRequest, "party">,
): CostBreakdown {
  const travelers = travelerCount(request.party);
  const nights = Math.max(itinerary.days.length - 1, 0);

  const flightsMinor =
    (itinerary.flights[0]?.pricePerPersonMinor ?? 0) * travelers;
  const lodgingMinor =
    (itinerary.lodging[0]?.pricePerNightMinor ?? 0) * nights;

  let foodMinor = 0;
  let activitiesMinor = 0;
  for (const day of itinerary.days) {
    for (const meal of day.meals) {
      foodMinor += MEAL_BAND_ESTIMATE_MINOR[meal.priceBand] * travelers;
    }
    for (const activity of day.activities) {
      activitiesMinor += activity.estCostMinor * travelers;
    }
  }

  const localTransportMinor = 0;
  const totalMinor =
    flightsMinor + lodgingMinor + foodMinor + activitiesMinor + localTransportMinor;

  return {
    flightsMinor,
    lodgingMinor,
    foodMinor,
    activitiesMinor,
    localTransportMinor,
    totalMinor,
    currency: CURRENCY,
  };
}

/**
 * Compare the breakdown total with the request budget.
 * - Per-person budgets are multiplied by the number of travelers.
 * - Strict: total must be <= budget.
 * - Flexible: total must be <= budget * 110%, checked with integers only.
 */
export function computeBudgetVerdict(
  breakdown: Pick<CostBreakdown, "totalMinor" | "currency">,
  request: Pick<TripRequest, "budget" | "party">,
): BudgetVerdict {
  const { budget } = request;
  const travelers = travelerCount(request.party);
  const budgetMinor = budget.perPerson
    ? budget.totalMinor * travelers
    : budget.totalMinor;
  const total = breakdown.totalMinor;
  const strict = budget.strictness === "strict";

  const fits = strict
    ? total <= budgetMinor
    : total * 100 <= budgetMinor * FLEXIBLE_MARGIN_PERCENT;

  const money = (minor: number) => formatMoney(minor, breakdown.currency);
  const scope = budget.perPerson
    ? ` (${money(budget.totalMinor)} per person × ${travelers} travelers)`
    : "";
  const budgetText = `${money(budgetMinor)} budget${scope}`;

  let explanation: string;
  if (total <= budgetMinor) {
    explanation = `${money(total)} total, within the ${budgetText} with ${money(budgetMinor - total)} to spare.`;
  } else if (fits) {
    explanation = `${money(total)} total, ${money(total - budgetMinor)} over the ${budgetText}, within the 10% flexibility margin.`;
  } else {
    explanation = `${money(total)} total, ${money(total - budgetMinor)} over the ${budgetText}.`;
  }

  return { fits, explanation };
}

function formatMoney(minor: number, currency: string): string {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency,
  }).format(minor / 100);
}
