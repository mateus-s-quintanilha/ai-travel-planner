// TripCraft AI — the day column both the live result and a saved trip render.
//
// The planning page (T016) and the stored-trip page (T019) show the same shape:
// a day header, its activities, its meals and the transit note, beside a 320px
// side column. Keeping that markup in one place means a layout fix lands on both
// screens instead of drifting between them.

import type { ReactNode } from "react";
import type { DayPlan } from "@/lib/schemas/trip";
import { ActivityCard } from "./ActivityCard";
import { MealList } from "./MealList";

interface ItineraryLayoutProps {
  /** The day to show; `null` while nothing has arrived or nothing is stored. */
  day: DayPlan | null;
  /** Trip city, appended to the Maps links on activities and meals. */
  city?: string;
  /** Shown in the day column when `day` is null (a skeleton, or an explanation). */
  empty: ReactNode;
  /** The side column — normally `<TripAside />` plus any page-specific card. */
  aside: ReactNode;
  /**
   * Heading level for the day title. The planner page already has its plan
   * title as an `h2`, the saved page as an `h1`, so each keeps a valid outline.
   */
  dayHeading?: "h2" | "h3";
  /** Content under the day column, inside the same column (e.g. practical notes). */
  dayFooter?: ReactNode;
}

export function ItineraryLayout({
  day,
  city,
  empty,
  aside,
  dayHeading = "h3",
  dayFooter,
}: ItineraryLayoutProps) {
  const Heading = dayHeading;

  return (
    <div className="mx-auto grid w-full max-w-[1240px] gap-5 px-6 py-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        {day ? (
          <>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[9px] font-extrabold uppercase tracking-[0.08em] text-[#869692]">
                  Day {day.dayNumber}
                </p>
                <Heading className="mt-1 font-display text-[18px] font-extrabold text-ink-deep">
                  {day.theme ?? day.cluster}
                </Heading>
              </div>
              <p className="text-[9px] font-semibold text-[#869692]">
                {day.cluster} · {day.walkingKmEstimate.toFixed(1)} km on foot
              </p>
            </div>

            <div className="grid gap-3">
              {day.activities.map((activity, index) => (
                <ActivityCard
                  key={`${day.dayNumber}-${index}`}
                  activity={activity}
                  index={index + 1}
                  city={city}
                />
              ))}
            </div>

            <MealList meals={day.meals} city={city} className="mt-3" />

            {day.transitNotes ? (
              <p className="mt-3 rounded-[10px] bg-[#f2f5f4] px-3 py-2 text-[9px] leading-relaxed text-[#6c7e7a]">
                {day.transitNotes}
              </p>
            ) : null}
          </>
        ) : (
          empty
        )}

        {dayFooter}
      </div>

      <div className="flex flex-col gap-3">{aside}</div>
    </div>
  );
}
