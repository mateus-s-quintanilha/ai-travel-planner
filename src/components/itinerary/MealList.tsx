import type { Itinerary } from "@/lib/schemas/trip";
import { mapsSearchUrl } from "./display";

type Meal = Itinerary["days"][number]["meals"][number];

interface MealListProps {
  meals: Meal[];
  /** Trip city, appended to each Maps search. */
  city?: string;
  className?: string;
}

/**
 * The day's meals, tied to the day's neighbourhood cluster (FR-014). Price
 * bands only — the planner never invents per-dish prices.
 */
export function MealList({ meals, city, className = "" }: MealListProps) {
  if (meals.length === 0) return null;

  return (
    <section aria-label="Meals" className={`grid gap-2 ${className}`}>
      {meals.map((meal, index) => (
        <div
          key={`${meal.type}-${index}`}
          className="grid grid-cols-[1fr_auto] items-center gap-x-3 rounded-[10px] border border-[#e8e1d6] bg-[#fffcf5] px-3 py-2.5"
        >
          <div className="min-w-0">
            <small className="block text-[7px] font-extrabold uppercase tracking-[0.06em] text-[#aa755d]">
              {meal.type}
            </small>
            <strong className="mt-1 block truncate text-[10px] font-bold text-ink">
              {meal.suggestion}
            </strong>
            <a
              href={mapsSearchUrl(meal.suggestion, city)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block text-[8px] font-bold text-teal underline underline-offset-2"
            >
              View on Google Maps
            </a>
            {meal.dishToTry ? (
              <p className="mt-1 text-[8px] leading-relaxed text-[#7f8c89]">
                Try the{" "}
                <mark className="bg-[#fee6dc] font-bold text-[#a9533d]">
                  {meal.dishToTry}
                </mark>
              </p>
            ) : null}
          </div>
          <span
            className="rounded-[5px] bg-[#f8eadd] px-1.5 py-1 text-[9px] font-extrabold text-[#9b664d]"
            title="Typical price band"
          >
            {meal.priceBand}
          </span>
        </div>
      ))}
    </section>
  );
}
