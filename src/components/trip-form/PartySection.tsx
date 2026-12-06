import { FormCard } from "./FormCard";
import { digitsOnly, PARTY_OPTIONS, type TripFormErrors, type TripFormValues } from "./form";
import {
  chipActiveClass,
  chipClass,
  chipRowClass,
  errorClass,
  inputClass,
  inputShellClass,
  labelClass,
} from "./ui";

interface SectionProps {
  values: TripFormValues;
  errors: TripFormErrors;
  onChange: (patch: Partial<TripFormValues>) => void;
}

function clampAdults(current: string, delta: number): string {
  const parsed = Number.parseInt(current, 10);
  const next = (Number.isNaN(parsed) ? 1 : parsed) + delta;
  return String(Math.min(12, Math.max(1, next)));
}

export function PartySection({ values, errors, onChange }: SectionProps) {
  const setChildAge = (index: number, age: string) => {
    const next = [...values.childrenAges];
    next[index] = age;
    onChange({ childrenAges: next });
  };

  const removeChild = (index: number) => {
    onChange({ childrenAges: values.childrenAges.filter((_, i) => i !== index) });
  };

  // Solo travellers are always one adult; the controls stay visible but locked.
  const isSolo = values.partyType === "solo";

  return (
    <FormCard step="04" title="Who's going">
      <div className="space-y-[18px]">
        <div>
          <span className={labelClass}>Travelling as</span>
          <div className={chipRowClass} role="group" aria-label="Party type">
            {PARTY_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`${chipClass} ${values.partyType === option.value ? chipActiveClass : ""}`}
                aria-pressed={values.partyType === option.value}
                onClick={() =>
                  onChange(
                    option.value === "solo"
                      ? { partyType: option.value, adults: "1" }
                      : { partyType: option.value },
                  )
                }
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-[11px] @md:grid-cols-[1fr_1fr]">
          <div>
            <span className={labelClass}>Adults</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="grid h-[33px] w-[33px] place-items-center rounded-full border border-[#d8e1de] bg-paper text-sm font-bold text-teal transition hover:bg-teal-soft"
                onClick={() => onChange({ adults: clampAdults(values.adults, -1) })}
                disabled={isSolo || Number(values.adults) <= 1}
                aria-label="Remove one adult"
              >
                −
              </button>
              <input
                id="trip-adults"
                className="h-[38px] w-12 rounded-[10px] border border-[#d9e1df] bg-[#fcfdfc] text-center text-xs font-bold text-ink-deep outline-none focus:border-teal"
                value={values.adults}
                onChange={(event) => onChange({ adults: digitsOnly(event.target.value) })}
                disabled={isSolo}
                inputMode="numeric"
                aria-invalid={Boolean(errors.adults)}
                aria-describedby={errors.adults ? "trip-adults-error" : undefined}
              />
              <button
                type="button"
                className="grid h-[33px] w-[33px] place-items-center rounded-full border border-[#d8e1de] bg-paper text-sm font-bold text-teal transition hover:bg-teal-soft"
                onClick={() => onChange({ adults: clampAdults(values.adults, 1) })}
                disabled={isSolo}
                aria-label="Add one adult"
              >
                +
              </button>
            </div>
            {errors.adults ? (
              <p id="trip-adults-error" className={errorClass} role="alert">
                {errors.adults}
              </p>
            ) : null}
          </div>

          <div>
            <span className={labelClass}>Children</span>
            <button
              type="button"
              className={`${chipClass} ${values.childrenAges.length ? chipActiveClass : ""}`}
              onClick={() => onChange({ childrenAges: [...values.childrenAges, ""] })}
            >
              + Add child
            </button>
          </div>
        </div>

        {values.childrenAges.length > 0 ? (
          <div className="space-y-2">
            {values.childrenAges.map((age, index) => (
              <div key={index} className="flex items-center gap-2">
                <label className="flex flex-1 items-center gap-2">
                  <span className="text-[10px] font-extrabold text-[#536764]">
                    Child {index + 1} age
                  </span>
                  <div className={`${inputShellClass} h-[38px] w-20`}>
                    <input
                      className={inputClass}
                      value={age}
                      onChange={(event) => setChildAge(index, digitsOnly(event.target.value))}
                      inputMode="numeric"
                      placeholder="6"
                    />
                  </div>
                </label>
                <button
                  type="button"
                  className="text-[10px] font-bold text-[#91a09d] transition hover:text-coral"
                  onClick={() => removeChild(index)}
                  aria-label={`Remove child ${index + 1}`}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {errors.childrenAges ? (
          <p className={errorClass} role="alert">
            {errors.childrenAges}
          </p>
        ) : null}
      </div>
    </FormCard>
  );
}
