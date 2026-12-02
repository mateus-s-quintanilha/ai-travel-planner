import { useState } from "react";
import { usePlaceSuggestions } from "@/hooks/usePlaceSuggestions";
import type { PlaceSuggestion } from "@/app/api/places/route";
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

interface PlaceFieldProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  error?: string;
  onTextChange: (text: string) => void;
  onSelect: (place: PlaceSuggestion) => void;
}

/** Text input with a city dropdown. The dropdown floats over the fields below it. */
function PlaceField({ id, label, value, placeholder, error, onTextChange, onSelect }: PlaceFieldProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const { places, loading } = usePlaceSuggestions(value, open);
  const listId = `${id}-options`;
  const errorId = `${id}-error`;
  const showList = open && places.length > 0;
  // Ignore a highlight that points past the current list.
  const highlighted = activeIndex < places.length ? activeIndex : -1;

  const choose = (place: PlaceSuggestion) => {
    onSelect(place);
    setOpen(false);
    setActiveIndex(-1);
  };

  return (
    <div className="relative">
      <label className="block">
        <span className={labelClass}>{label}</span>
        <div className={`${inputShellClass} ${error ? inputShellErrorClass : ""}`}>
          <input
            id={id}
            className={inputClass}
            value={value}
            onChange={(event) => {
              onTextChange(event.target.value);
              setOpen(true);
              setActiveIndex(-1);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setOpen(false);
              } else if (event.key === "ArrowDown" && places.length > 0) {
                event.preventDefault();
                setOpen(true);
                setActiveIndex(highlighted < places.length - 1 ? highlighted + 1 : 0);
              } else if (event.key === "ArrowUp" && places.length > 0) {
                event.preventDefault();
                setOpen(true);
                setActiveIndex(highlighted > 0 ? highlighted - 1 : places.length - 1);
              } else if (event.key === "Enter" && showList && highlighted >= 0) {
                event.preventDefault();
                choose(places[highlighted]);
              }
            }}
            placeholder={placeholder}
            autoComplete="off"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-busy={loading}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            aria-activedescendant={highlighted >= 0 ? `${listId}-${highlighted}` : undefined}
          />
        </div>
        {error ? (
          <p id={errorId} className={errorClass} role="alert">
            {error}
          </p>
        ) : null}
      </label>
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-[10px] border border-[#d9e1df] bg-white shadow-[0_8px_20px_#15403d17]"
        >
          {places.map((place, index) => (
            <li
              key={place.label}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === highlighted}
            >
              <button
                type="button"
                tabIndex={-1}
                className={`block w-full cursor-pointer px-3 py-2 text-left text-xs font-semibold text-ink-deep hover:bg-teal-soft ${index === highlighted ? "bg-teal-soft" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(place)}
              >
                {place.city}
                <span className="ml-1.5 text-[10px] font-normal text-muted">{place.country}</span>
              </button>
            </li>
          ))}
          <li className="px-3 py-1.5 text-[9px] text-muted">Suggestions © OpenStreetMap contributors</li>
        </ul>
      ) : null}
    </div>
  );
}

export function DestinationSection({ values, errors, onChange }: SectionProps) {
  const [picked, setPicked] = useState<PlaceSuggestion | null>(null);

  return (
    <FormCard step="01" title="Destination">
      <div className={fieldGridClass}>
        <PlaceField
          id="trip-origin"
          label="Departing from"
          value={values.originLabel}
          placeholder="Berlin, Germany"
          error={errors.originLabel}
          onTextChange={(originLabel) => onChange({ originLabel })}
          onSelect={(place) => onChange({ originLabel: place.label })}
        />

        <PlaceField
          id="trip-city"
          label="Going to"
          value={values.city}
          placeholder="Lisbon"
          error={errors.city}
          onTextChange={(city) => {
            // A typed city no longer matches the picked suggestion, so drop its country.
            const stale = picked !== null && city !== picked.city;
            if (stale) setPicked(null);
            onChange(stale ? { city, country: "" } : { city });
          }}
          onSelect={(place) => {
            setPicked(place);
            onChange({ city: place.city, country: place.country });
          }}
        />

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
