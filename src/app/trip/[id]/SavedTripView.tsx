"use client";

// TripCraft AI — the stored-trip page body (task T019).
//
// A read-only view of a plan that already exists: the same `ItineraryLayout` and
// `TripAside` the live result uses (so the two screens cannot drift), driven by
// the stored JSON, with the demo banner and provenance line that keep a
// re-opened plan honest (FR-012, FR-017, FR-021).

import Link from "next/link";
import { useState } from "react";
import { DayTabs } from "@/components/itinerary/DayTabs";
import { DemoBanner } from "@/components/itinerary/DemoBanner";
import { ItineraryLayout } from "@/components/itinerary/ItineraryLayout";
import { ProvenanceLine } from "@/components/itinerary/ProvenanceLine";
import { TripAside } from "@/components/itinerary/TripAside";
import { engineLabel } from "@/components/itinerary/display";
import { pickActiveDay } from "@/components/planner/progress";
import type { SavedTrip, TripVersionSummary } from "./load-trip";

interface SavedTripViewProps {
  trip: SavedTrip;
  /** Earlier revisions, newest first; empty for a first generation. */
  earlierVersions: TripVersionSummary[];
}

function versionDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function SavedTripView({ trip, earlierVersions }: SavedTripViewProps) {
  const plan = trip.itinerary;
  const [requestedDay, setRequestedDay] = useState<number | null>(null);
  const activeDay = pickActiveDay(plan.days, requestedDay);
  const day = plan.days.find((entry) => entry.dayNumber === activeDay) ?? null;
  const place = [plan.destination.city, plan.destination.country]
    .filter(Boolean)
    .join(", ");
  const adults = trip.request?.party?.adults ?? 1;

  return (
    <>
      <DemoBanner engineUsed={trip.engineUsed} />

      <header className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-4 px-6 py-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 font-display text-[20px] font-extrabold tracking-[-0.04em] text-ink-deep"
        >
          <span
            aria-hidden="true"
            className="grid h-9 w-9 -rotate-2 place-items-center rounded-[11px] bg-teal text-[15px] text-white"
          >
            ✦
          </span>
          TripCraft
          <span className="-ml-1 rounded-[5px] bg-coral-soft px-1.5 py-0.5 text-[9px] font-bold tracking-[0.08em] text-coral">
            AI
          </span>
        </Link>
        <Link
          href="/"
          className="rounded-[9px] border border-line bg-paper px-3.5 py-2 text-[10px] font-bold text-teal transition hover:-translate-y-0.5"
        >
          Plan another trip
        </Link>
      </header>

      <main className="flex-1 pb-20">
        <section className="mx-auto w-full max-w-[1240px] px-6 pb-6">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-coral">
            {place}
          </p>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
            <h1 className="max-w-[720px] font-display text-[clamp(26px,3.4vw,40px)] font-extrabold leading-[1.1] tracking-[-0.04em] text-ink-deep">
              {plan.title}
            </h1>
            <ProvenanceLine
              engine={trip.engineUsed ?? "unknown"}
              costMilliCents={trip.generationCostMilliCents}
              generatedAt={trip.createdAt}
            />
          </div>
          <p className="mt-3 max-w-[760px] text-[12px] leading-relaxed text-muted">
            {plan.summary}
          </p>
          <p className="mt-2 text-[9px] font-semibold text-[#869692]">
            Saved plan · {plan.days.length} {plan.days.length === 1 ? "day" : "days"} · nothing is
            regenerated when you reopen this link
          </p>
        </section>

        <DayTabs
          days={plan.days}
          activeDayNumber={activeDay ?? undefined}
          onSelect={setRequestedDay}
        />

        <ItineraryLayout
          day={day}
          city={plan.destination.city}
          dayHeading="h2"
          empty={
            <p className="rounded-xl border border-line bg-paper p-6 text-[11px] text-muted">
              This plan has no days stored.
            </p>
          }
          dayFooter={
            plan.practicalNotes.length > 0 ? (
              <section
                aria-label="Good to know"
                className="mt-5 rounded-2xl border border-line bg-paper p-5"
              >
                <h2 className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#869692]">
                  Good to know
                </h2>
                <ul className="mt-2.5 grid gap-2">
                  {plan.practicalNotes.map((note, index) => (
                    <li
                      key={`${note.kind}-${index}`}
                      className="text-[10px] leading-relaxed text-[#647571]"
                    >
                      <strong className="mr-1.5 text-[9px] font-extrabold uppercase tracking-[0.06em] text-coral">
                        {note.kind}
                      </strong>
                      {note.note}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null
          }
          aside={
            <TripAside
              plan={plan}
              adults={adults}
              extra={
                earlierVersions.length > 0 ? (
                  <section
                    aria-label="Earlier versions"
                    className="rounded-2xl border border-line bg-paper p-5 shadow-[0_6px_24px_#15403d0b]"
                  >
                    <h2 className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#869692]">
                      Earlier versions
                    </h2>
                    <ul className="mt-2.5 grid gap-2">
                      {earlierVersions.map((version) => (
                        <li key={version.id}>
                          <Link
                            href={`/trip/${encodeURIComponent(version.id)}`}
                            className="text-[10px] font-bold text-teal underline underline-offset-2"
                          >
                            {versionDate(version.createdAt)} ·{" "}
                            {engineLabel(version.engineUsed ?? "")}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null
              }
            />
          }
        />
      </main>
    </>
  );
}
