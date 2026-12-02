import { FormCard } from "./FormCard";
import type { TripFormErrors, TripFormValues } from "./form";
import {
  errorClass,
  fieldGridClass,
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

export function DestinationSection({ values, errors, onChange }: SectionProps) {
  return (
    <FormCard step="01" title="Destination">
      <div className={fieldGridClass}>
        <label className="block">
          <span className={labelClass}>Departing from</span>
          <div
            className={`${inputShellClass} ${errors.originLabel ? inputShellErrorClass : ""}`}
          >
            <input
              id="trip-origin"
              className={inputClass}
              value={values.originLabel}
              onChange={(event) => onChange({ originLabel: event.target.value })}
              placeholder="Berlin, Germany"
              autoComplete="off"
              aria-invalid={Boolean(errors.originLabel)}
              aria-describedby={errors.originLabel ? "trip-origin-error" : undefined}
            />
          </div>
          {errors.originLabel ? (
            <p id="trip-origin-error" className={errorClass} role="alert">
              {errors.originLabel}
            </p>
          ) : null}
        </label>

        <label className="block">
          <span className={labelClass}>Going to</span>
          <div
            className={`${inputShellClass} ${errors.city ? inputShellErrorClass : ""}`}
          >
            <input
              id="trip-city"
              className={inputClass}
              value={values.city}
              onChange={(event) => onChange({ city: event.target.value })}
              placeholder="Lisbon"
              autoComplete="off"
              aria-invalid={Boolean(errors.city)}
              aria-describedby={errors.city ? "trip-city-error" : undefined}
            />
          </div>
          {errors.city ? (
            <p id="trip-city-error" className={errorClass} role="alert">
              {errors.city}
            </p>
          ) : null}
        </label>

        <label className="block">
          <span className={labelClass}>
            Country<span className={optionalClass}>Optional</span>
          </span>
          <div className={inputShellClass}>
            <input
              id="trip-country"
              className={inputClass}
              value={values.country}
              onChange={(event) => onChange({ country: event.target.value })}
              placeholder="Portugal"
              autoComplete="off"
            />
          </div>
        </label>
      </div>
    </FormCard>
  );
}
