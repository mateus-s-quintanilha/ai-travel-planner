"use client";

// TripCraft AI — the planning page (task T016).
//
// One view takes the trip request through its whole life: the form, the stream
// (progress → days appearing one by one), the finished itinerary with its share
// link, and the failure state that keeps every answer the reader typed (FR-018).
// All rendering is driven by the validated partial itinerary — no field is
// re-parsed or re-derived from model text (contracts/api.md § 3).

import { useEffect, useRef, useState } from "react";
import { ActivityCard } from "@/components/itinerary/ActivityCard";
import { BudgetVerdict } from "@/components/itinerary/BudgetVerdict";
import { CostBreakdown } from "@/components/itinerary/CostBreakdown";
import { DayTabs } from "@/components/itinerary/DayTabs";
import { DemoBanner } from "@/components/itinerary/DemoBanner";
import { FlightList } from "@/components/itinerary/FlightList";
import { LodgingList } from "@/components/itinerary/LodgingList";
import { engineLabel } from "@/components/itinerary/display";
import { MealList } from "@/components/itinerary/MealList";
import { ProvenanceLine } from "@/components/itinerary/ProvenanceLine";
import { TripForm } from "@/components/trip-form/TripForm";
import { useGeneration } from "@/hooks/useGeneration";
import type { TripRequest } from "@/lib/schemas/trip";
import { chainLabel, describeFailure, pickActiveDay, planningStatus, sharePath } from "./progress";

export function PlannerExperience() {
  const { state, start, retry } = useGeneration();
  const [requestedDay, setRequestedDay] = useState<number | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const plan = state.partialItinerary;
  const days = plan?.days ?? [];
  const activeDay = pickActiveDay(days, requestedDay);
  const day = days.find((entry) => entry.dayNumber === activeDay) ?? null;

  const progress = planningStatus({
    status: state.status,
    request: state.request,
    daysArrived: days.length,
  });
  const failure = state.status === "error" && state.error ? describeFailure(state.error) : null;
  const done = state.status === "done" ? state.result : null;
  const hasPlan = days.length > 0 || Boolean(plan?.title);
  const isStreaming = state.status === "streaming";

  // Bring the result into view as soon as a run starts, so the loading state is the first thing read.
  useEffect(() => {
    if (isStreaming) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [isStreaming, state.request]);

  async function handleSubmit(request: TripRequest) {
    setRequestedDay(null);
    await start(request);
  }

  const destination = plan?.destination;
  const place = destination?.city
    ? [destination.city, destination.country].filter(Boolean).join(", ")
    : null;

  return (
    <>
      <DemoBanner demoMode={done?.demoMode} engineUsed={done?.engine} />

      <header className="mx-auto flex w-full max-w-[1240px] items-center justify-between gap-4 px-6 py-6">
        <span className="flex items-center gap-2.5 font-display text-[20px] font-extrabold tracking-[-0.04em] text-ink-deep">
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
        </span>
        <span className="hidden text-[11px] font-semibold text-muted sm:block">
          Europe-first · priced in euros · estimates labelled
        </span>
      </header>

      <main className="flex-1 pb-20">
        <section className="mx-auto w-full max-w-[1240px] px-6 pb-8">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-teal">
            Plan a real trip
          </p>
          <h1 className="mt-3 max-w-[650px] font-display text-[clamp(32px,4vw,52px)] font-extrabold leading-[1.05] tracking-[-0.045em] text-ink-deep">
            Tell us the trip. <span className="text-coral">We craft the days.</span>
          </h1>
          <p className="mt-4 max-w-[560px] text-[14px] leading-relaxed text-muted">
            Neighbourhood-clustered days, meals worth the detour, and an honest budget
            verdict — every price in euros, every estimate labelled.
          </p>
        </section>

        <section aria-label="Trip request" className="mx-auto w-full max-w-[1240px] px-6 pb-12">
          {progress ? (
            <div
              role="status"
              aria-live="polite"
              className="mb-4 flex items-center gap-3 rounded-xl border border-[#bcdad4] bg-[#eef8f5] px-4 py-3"
            >
              <span
                aria-hidden="true"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-teal text-[13px] text-white"
              >
                ✦
              </span>
              <div className="min-w-0">
                <strong className="block text-[11px] font-bold text-teal">{progress.title}</strong>
                <small className="block text-[9px] leading-relaxed text-[#66817d]">
                  {progress.detail}
                </small>
                {state.engineChain.length > 0 ? (
                  <small className="mt-0.5 block text-[8px] font-semibold text-[#7e908c]">
                    Engines: {chainLabel(state.engineChain, engineLabel)}
                  </small>
                ) : null}
              </div>
            </div>
          ) : null}

          {failure ? (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-[#f0c9b3] bg-coral-soft px-4 py-3.5"
            >
              <strong className="block text-[11px] font-extrabold text-[#8a3b28]">
                {failure.title}
              </strong>
              <p className="mt-1 text-[10px] leading-relaxed text-[#8a3b28]">{failure.detail}</p>
              {failure.retryable ? (
                <button
                  type="button"
                  onClick={() => void retry()}
                  className="mt-2.5 cursor-pointer rounded-[9px] bg-[#8a3b28] px-3.5 py-2 text-[10px] font-bold text-white transition hover:-translate-y-0.5"
                >
                  Try the same trip again
                </button>
              ) : null}
            </div>
          ) : null}

          <TripForm onSubmit={handleSubmit} />
        </section>

        <div ref={resultRef} className="scroll-mt-6" />
        {hasPlan || isStreaming ? (
          <section aria-label="Itinerary" className="border-t border-line bg-white/70 pb-10">
            <div className="mx-auto w-full max-w-[1240px] px-6 pt-8">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-coral">
                    {place ?? "Your itinerary"}
                  </p>
                  <h2 className="mt-1 font-display text-[24px] font-extrabold tracking-[-0.03em] text-ink-deep">
                    {plan?.title ?? "Your plan is taking shape"}
                  </h2>
                </div>
                {done ? (
                  <ProvenanceLine engine={done.engine} costMilliCents={done.costMilliCents} />
                ) : (
                  <p className="text-[9px] font-semibold text-[#869692]">
                    Still writing — provenance appears when the plan is finished.
                  </p>
                )}
              </div>
              {plan?.summary ? (
                <p className="mt-2 max-w-[760px] text-[12px] leading-relaxed text-muted">
                  {plan.summary}
                </p>
              ) : null}
            </div>

            <DayTabs
              days={days}
              activeDayNumber={activeDay ?? undefined}
              onSelect={setRequestedDay}
              className="mt-6"
            />

            <div className="mx-auto grid w-full max-w-[1240px] gap-5 px-6 py-8 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0">
                {!day && isStreaming ? (
                  <div aria-hidden="true" className="grid gap-3">
                    {[0, 1, 2].map((slot) => (
                      <div
                        key={slot}
                        className="h-[104px] animate-pulse rounded-2xl border border-line bg-paper p-5"
                        style={{ animationDelay: `${slot * 150}ms` }}
                      >
                        <div className="h-2.5 w-1/4 rounded-full bg-[#e3ebe8]" />
                        <div className="mt-3 h-3.5 w-3/5 rounded-full bg-[#e3ebe8]" />
                        <div className="mt-2.5 h-2.5 w-4/5 rounded-full bg-[#eef3f1]" />
                      </div>
                    ))}
                  </div>
                ) : day ? (
                  <>
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <p className="text-[9px] font-extrabold uppercase tracking-[0.08em] text-[#869692]">
                          Day {day.dayNumber}
                        </p>
                        <h3 className="mt-1 font-display text-[18px] font-extrabold text-ink-deep">
                          {day.theme ?? day.cluster}
                        </h3>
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
                          city={destination?.city}
                        />
                      ))}
                    </div>

                    <MealList meals={day.meals} city={destination?.city} className="mt-3" />

                    {day.transitNotes ? (
                      <p className="mt-3 rounded-[10px] bg-[#f2f5f4] px-3 py-2 text-[9px] leading-relaxed text-[#6c7e7a]">
                        {day.transitNotes}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="rounded-xl border border-line bg-paper p-6 text-[11px] text-muted">
                    The first day is on its way.
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-3">
                {plan?.flights?.length ? (
                  <FlightList
                    flights={plan.flights}
                    currency={plan.costBreakdown?.currency ?? "EUR"}
                    adults={state.request?.party.adults ?? 1}
                  />
                ) : null}
                {plan?.lodging?.length ? (
                  <LodgingList
                    lodging={plan.lodging}
                    city={destination?.city}
                    checkIn={plan.flights?.[0]?.departDate ?? plan.days?.[0]?.date}
                    checkOut={plan.flights?.[0]?.returnDate ?? plan.days?.[plan.days.length - 1]?.date}
                    adults={state.request?.party.adults ?? 1}
                    currency={plan.costBreakdown?.currency ?? "EUR"}
                  />
                ) : null}
                {plan?.costBreakdown ? <CostBreakdown breakdown={plan.costBreakdown} /> : null}
                {plan?.budgetVerdict ? (
                  <BudgetVerdict
                    verdict={plan.budgetVerdict}
                    totalMinor={plan.costBreakdown?.totalMinor}
                  />
                ) : null}

                {done ? (
                  <section
                    aria-label="Share this trip"
                    className="rounded-2xl border border-line bg-paper p-5 shadow-[0_6px_24px_#15403d0b]"
                  >
                    <h2 className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#869692]">
                      Saved · share link
                    </h2>
                    <p className="mt-2 text-[10px] leading-relaxed text-muted">
                      This link reopens the same plan — nothing is regenerated.
                    </p>
                    <a
                      href={sharePath(done.tripId)}
                      className="mt-3 inline-block break-all text-[10px] font-bold text-teal underline underline-offset-2"
                    >
                      {sharePath(done.tripId)}
                    </a>
                  </section>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}
      </main>
    </>
  );
}
