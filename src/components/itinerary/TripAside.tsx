// TripCraft AI — the side column of a trip result.
//
// Flights, where to stay, the itemised cost card and the budget verdict appear
// in that order on both the live result (T016) and a saved trip (T019). The
// slices are optional because the planner renders this while the plan is still
// streaming in; `extra` lets each page append its own card (share link, earlier
// versions) after the shared ones without duplicating the rest.

import type { ReactNode } from "react";
import type { DayPlan, Itinerary } from "@/lib/schemas/trip";
import { BudgetVerdict } from "./BudgetVerdict";
import { CostBreakdown } from "./CostBreakdown";
import { FlightList } from "./FlightList";
import { LodgingList } from "./LodgingList";

/** The plan slices the side column reads — all optional while a plan streams. */
export interface AsidePlan {
  flights?: Itinerary["flights"];
  lodging?: Itinerary["lodging"];
  costBreakdown?: Itinerary["costBreakdown"];
  budgetVerdict?: Itinerary["budgetVerdict"];
  days?: Pick<DayPlan, "date">[];
  destination?: { city?: string };
}

interface TripAsideProps {
  plan: AsidePlan;
  /** Party size for the live fare/rate lookups. */
  adults: number;
  /** Page-specific cards rendered after the shared blocks. */
  extra?: ReactNode;
}

export function TripAside({ plan, adults, extra }: TripAsideProps) {
  const flights = plan.flights ?? [];
  const days = plan.days ?? [];
  const firstFlight = flights[0];
  const currency = plan.costBreakdown?.currency ?? "EUR";
  // The stay spans the flight dates when the plan has them, else the planned days.
  const checkIn = firstFlight?.departDate ?? days[0]?.date;
  const checkOut = firstFlight?.returnDate ?? days[days.length - 1]?.date;

  return (
    <div className="flex flex-col gap-3">
      {flights.length > 0 ? (
        <FlightList flights={flights} currency={currency} adults={adults} />
      ) : null}
      {plan.lodging?.length ? (
        <LodgingList
          lodging={plan.lodging}
          city={plan.destination?.city}
          checkIn={checkIn}
          checkOut={checkOut}
          adults={adults}
          currency={currency}
        />
      ) : null}
      {plan.costBreakdown ? <CostBreakdown breakdown={plan.costBreakdown} /> : null}
      {plan.budgetVerdict ? (
        <BudgetVerdict
          verdict={plan.budgetVerdict}
          totalMinor={plan.costBreakdown?.totalMinor}
        />
      ) : null}
      {extra}
    </div>
  );
}
