import { FormCard } from "./FormCard";
import { digitsOnly, todayIso, type TripFormErrors, type TripFormValues } from "./form";
import {
  errorClass,
  fieldGridClass,
  hintClass,
  inputClass,
  inputShellClass,
  inputShellErrorClass,
  labelClass,
  optionalClass,
} from "./ui";

interface SectionProps {
  values: TripFormValues;
  errors: TripFormErrors;
  onChange: (patch: Partial<TripFormValues>) => void;
}

export function DatesSection({ values, errors, onChange }: SectionProps) {
  return (
    <FormCard step="02" title="Dates & duration">
      <div className={fieldGridClass}>
        <label className="block">
          <span className={labelClass}>Days — minimum</span>
          <div
            className={`${inputShellClass} ${errors.durationMin ? inputShellErrorClass : ""}`}
          >
            <input
              id="trip-duration-min"
              className={inputClass}
              value={values.durationMin}
              onChange={(event) => onChange({ durationMin: digitsOnly(event.target.value) })}
              inputMode="numeric"
              aria-invalid={Boolean(errors.durationMin)}
            />
            <small className="text-[9px] font-bold text-[#91a09d]">1–30</small>
          </div>
        </label>

        <label className="block">
          <span className={labelClass}>Days — maximum</span>
          <div
            className={`${inputShellClass} ${errors.durationMax ? inputShellErrorClass : ""}`}
          >
            <input
              id="trip-duration-max"
              className={inputClass}
              value={values.durationMax}
              onChange={(event) => onChange({ durationMax: digitsOnly(event.target.value) })}
              inputMode="numeric"
              aria-invalid={Boolean(errors.durationMax)}
            />
            <small className="text-[9px] font-bold text-[#91a09d]">1–30</small>
          </div>
        </label>

        <span className="hidden sm:block" />
      </div>

      {errors.durationMin || errors.durationMax ? (
        <p className={errorClass} role="alert">
          {errors.durationMin ?? errors.durationMax}
        </p>
      ) : null}

      <div className={`${fieldGridClass} mt-[18px]`}>
        <label className="block">
          <span className={labelClass}>
            Earliest start<span className={optionalClass}>Optional</span>
          </span>
          <div
            className={`${inputShellClass} ${errors.earliest ? inputShellErrorClass : ""}`}
          >
            <input
              id="trip-earliest"
              type="date"
              className={inputClass}
              value={values.earliest}
              min={todayIso()}
              onChange={(event) => onChange({ earliest: event.target.value })}
              aria-invalid={Boolean(errors.earliest)}
            />
          </div>
        </label>

        <label className="block">
          <span className={labelClass}>
            Latest start<span className={optionalClass}>Optional</span>
          </span>
          <div
            className={`${inputShellClass} ${errors.latest ? inputShellErrorClass : ""}`}
          >
            <input
              id="trip-latest"
              type="date"
              className={inputClass}
              value={values.latest}
              min={todayIso()}
              onChange={(event) => onChange({ latest: event.target.value })}
              aria-invalid={Boolean(errors.latest)}
            />
          </div>
        </label>
      </div>

      {errors.earliest || errors.latest ? (
        <p className={errorClass} role="alert">
          {errors.earliest ?? errors.latest}
        </p>
      ) : null}

      <p className={hintClass}>
        Dates are optional — the plan will fit anywhere inside your day range.
      </p>
    </FormCard>
  );
}
