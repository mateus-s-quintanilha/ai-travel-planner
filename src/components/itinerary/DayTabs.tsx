"use client";

import { useState } from "react";
import type { DayPlan } from "@/lib/schemas/trip";
import { dayTabSummary } from "./display";

interface DayTabsProps {
  /** Every day that has arrived so far; partial streams may add more later. */
  days: DayPlan[];
  /** Controlled selection (1-based day number). Omit to let the strip manage itself. */
  activeDayNumber?: number;
  onSelect?: (dayNumber: number) => void;
  className?: string;
}

/**
 * The prototype's `day-tabs`: one tab per day, labelled with the day number,
 * its theme/neighbourhood and its date or walking distance (FR-014).
 */
export function DayTabs({
  days,
  activeDayNumber,
  onSelect,
  className = "",
}: DayTabsProps) {
  const [selected, setSelected] = useState(days[0]?.dayNumber ?? 1);

  if (days.length === 0) return null;

  const requested = activeDayNumber ?? selected;
  const active = days.some((day) => day.dayNumber === requested)
    ? requested
    : days[0].dayNumber;

  function choose(dayNumber: number) {
    if (activeDayNumber === undefined) setSelected(dayNumber);
    onSelect?.(dayNumber);
  }

  return (
    <div className={`overflow-x-auto border-b border-line bg-paper ${className}`}>
      <div
        role="tablist"
        aria-label="Itinerary days"
        className="mx-auto grid w-full"
        style={{
          gridTemplateColumns: `repeat(${days.length}, minmax(150px, 1fr))`,
          maxWidth: "1360px",
        }}
      >
        {days.map((day) => {
          const summary = dayTabSummary(day);
          const isActive = day.dayNumber === active;

          return (
            <button
              key={day.dayNumber}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => choose(day.dayNumber)}
              className={`relative min-h-[82px] border-r border-[#edf0ef] px-[17px] py-[15px] text-left transition first:border-l ${
                isActive ? "bg-[#f9fbfa]" : "bg-paper hover:bg-[#fcfdfc]"
              }`}
            >
              <span className="mb-1 block text-[8px] font-extrabold uppercase tracking-[0.06em] text-[#91a09d]">
                {summary.kicker}
              </span>
              <strong
                className={`mb-0.5 block truncate text-[11px] font-bold ${
                  isActive ? "text-teal" : "text-ink"
                }`}
              >
                {summary.title}
              </strong>
              <small className="block truncate text-[8px] font-semibold text-[#869692]">
                {summary.meta}
              </small>
              <span
                aria-hidden="true"
                className={`absolute inset-x-[15px] bottom-0 h-[3px] rounded-t-[3px] transition ${
                  isActive ? "bg-teal" : "bg-transparent"
                }`}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
