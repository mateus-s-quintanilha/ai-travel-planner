import { useState } from "react";
import { usePlaceSuggestions } from "@/hooks/usePlaceSuggestions";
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
  const [open, setOpen] = useState(false);
  const { places, loading } = usePlaceSuggestions(values.city, open);
  const showList = open && places.length > 0;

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
              onChange={(event) => {
                onChange({ city: event.target.value });
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setOpen(false);
              }}
              placeholder="Lisbon"
              autoComplete="off"
              role="combobox"
              aria-expanded={showList}
              aria-controls="trip-city-options"
              aria-autocomplete="list"
              aria-busy={loading}
              aria-invalid={Boolean(errors.city)}
              aria-describedby={errors.city ? "trip-city-error" : undefined}
            />
          </div>
          {showList ? (
            <ul
              id="trip-city-options"
              role="listbox"
              aria-label="City suggestions"
              className="mt-1.5 overflow-hidden rounded-[10px] border border-[#d9e1df] bg-white shadow-[0_8px_20px_#15403d17]"
            >
              {places.map((place) => (
                <li key={place.label} role="option" aria-selected={false}>
                  <button
                    type="button"
                    className="block w-full cursor-pointer px-3 py-2 text-left text-xs font-semibold text-ink-deep hover:bg-teal-soft"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onChange({ city: place.city, country: place.country });
                      setOpen(false);
                    }}
                  >
                    {place.city}
                    <span className="ml-1.5 text-[10px] font-normal text-muted">{place.country}</span>
                  </button>
                </li>
              ))}
              <li className="px-3 py-1.5 text-[9px] text-muted">Suggestions © OpenStreetMap contributors</li>
            </ul>
          ) : null}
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
