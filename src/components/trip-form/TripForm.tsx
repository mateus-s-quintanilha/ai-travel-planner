"use client";

import { useRef, useState, type FormEvent } from "react";
import type { TripRequest } from "@/lib/schemas/trip";
import { BudgetSection } from "./BudgetSection";
import { DatesSection } from "./DatesSection";
import { DestinationSection } from "./DestinationSection";
import {
  createSubmitGuard,
  hasErrors,
  initialValues,
  toTripRequest,
  validateTripForm,
  type TripFormErrors,
  type TripFormValues,
} from "./form";
import { InterestsSection } from "./InterestsSection";
import { PaceSection } from "./PaceSection";
import { PartySection } from "./PartySection";

export interface TripFormProps {
  /** Wired to the generation stream in T016; omitted in isolation. */
  onSubmit?: (request: TripRequest) => void | Promise<void>;
}

export function TripForm({ onSubmit }: TripFormProps) {
  const [values, setValues] = useState<TripFormValues>(initialValues);
  const [errors, setErrors] = useState<TripFormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const guard = useRef(createSubmitGuard()).current;

  const change = (patch: Partial<TripFormValues>) => {
    setValues((previous) => ({ ...previous, ...patch }));
    // Clear errors for the fields the user just touched.
    setErrors((previous) => {
      const next = { ...previous };
      for (const key of Object.keys(patch)) delete next[key as keyof TripFormValues];
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!guard.begin()) return;

    const found = validateTripForm(values);
    if (hasErrors(found)) {
      setErrors(found);
      guard.end();
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      await onSubmit?.(toTripRequest(values));
    } finally {
      setSubmitting(false);
      guard.end();
    }
  };

  const errorCount = Object.keys(errors).length;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mx-auto w-full max-w-3xl space-y-4"
      aria-label="Trip request"
    >
      <div className="space-y-4 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-4 md:space-y-0">
        <DestinationSection values={values} errors={errors} onChange={change} />
        <DatesSection values={values} errors={errors} onChange={change} />
        <BudgetSection values={values} errors={errors} onChange={change} />
        <PartySection values={values} errors={errors} onChange={change} />
        <PaceSection values={values} onChange={change} />
        <InterestsSection values={values} onChange={change} />
      </div>

      {errorCount > 0 ? (
        <p
          role="alert"
          className="rounded-xl bg-coral-soft px-4 py-3 text-[11px] font-bold text-[#a83f2c]"
        >
          {errorCount === 1
            ? "One field needs attention before we can plan."
            : `${errorCount} fields need attention before we can plan.`}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="flex min-h-[67px] w-full cursor-pointer items-center gap-3 rounded-[14px] bg-teal px-5 text-left text-white shadow-[0_12px_25px_#0e666238] transition hover:-translate-y-0.5 hover:shadow-[0_16px_30px_#0e666245] disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:translate-y-0"
      >
        <span className="grid h-[37px] w-[37px] place-items-center rounded-[11px] bg-white/15 text-coral-soft">
          ✦
        </span>
        <span className="flex-1">
          <strong className="mb-1 block font-display text-sm">
            {submitting ? "Crafting your trip…" : "Craft my itinerary"}
          </strong>
          <small className="block text-[10px] text-white/70">
            {submitting
              ? "Day-by-day plans are streaming in"
              : "Takes about a minute — your form stays put if anything fails"}
          </small>
        </span>
      </button>
    </form>
  );
}
